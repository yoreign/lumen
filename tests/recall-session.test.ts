import { describe, expect, it } from 'vitest'
import { gradeCard } from '../src/recall/fsrs'
import { createCard, dueCards, planBatch, reviewQueue } from '../src/recall/scheduler'
import type { ReviewBatch } from '../src/recall/types'

const now = Date.parse('2026-08-01T12:00:00Z')
const fresh = Array.from({ length: 30 }, (_, i) => createCard({ id: 'new' + i, deck: 'Stars' }, now))
const scheduled = gradeCard(
  createCard({ id: 'review', deck: 'Stars' }, now),
  4,
  now - 10 * 86400000,
).card
const learning = gradeCard(
  createCard({ id: 'miss', deck: 'Light', flagged: true }, now),
  1,
  now - 60000,
).card
const library = [...fresh, scheduled, learning]
const batch: ReviewBatch = { limit: 5, newLimit: 2 }

describe('short reviews', () => {
  it('previews the same scheduled and unseen counts as the actual session, without changing the library', () => {
    const original = structuredClone(library)
    const plan = planBatch(dueCards(library, now), batch)
    expect(plan).toEqual({ cards: [learning, scheduled, fresh[0], fresh[1]], reviews: 2, newCards: 2 })
    expect(reviewQueue(library, { batch }, now)).toEqual(plan.cards)
    expect(library).toEqual(original)
  })

  it.each([5, 10, 20] as const)(
    'caps a mixed queue at %i, even with room for more new cards',
    (limit) => {
      const options = { batch: { limit, newLimit: limit } }
      expect(reviewQueue(library, options, now)).toEqual([
        learning,
        scheduled,
        ...fresh.slice(0, limit - 2),
      ])
      expect(reviewQueue(fresh, options, now)).toEqual(fresh.slice(0, limit))
    },
  )

  it('does not fill a reviews-only session with new or early cards', () => {
    const options = { batch: { ...batch, newLimit: 0 } }
    expect(reviewQueue(library, options, now - 1)).toEqual([scheduled])
    expect(reviewQueue(library, options, now)).toEqual([learning, scheduled])
    expect(reviewQueue(fresh, options, now)).toEqual([])
    const more = fresh.map((card) => ({ ...scheduled, id: card.id }))
    expect(reviewQueue(more, options, now)).toEqual(more.slice(0, 5))
  })

  it('applies deck and status selections before allocating slots, skipping suspended and buried cards', () => {
    const flagged = fresh.slice(0, 5).map((card, i) => ({
      ...card,
      flagged: i !== 2,
      suspended: i === 0,
      buriedUntil: i === 1 ? now + 1000 : undefined,
    }))
    const source = [learning, ...flagged]
    const ids = source.filter((card) => card.flagged).map((card) => card.id)
    expect(reviewQueue(source, { batch, ids, deck: 'Stars' }, now)).toEqual(flagged.slice(3))
    expect(reviewQueue(source, { batch, ids, deck: 'Light' }, now)).toEqual([learning])
    expect(reviewQueue(source, { batch, ids: [] }, now)).toEqual([])
  })

  it('rechecks the queue each pass while leaving unrestricted review and practice intact', () => {
    const [first, second] = reviewQueue(fresh, { batch }, now)
    const missed = gradeCard(first, 1, now).card
    const easy = gradeCard(second, 4, now).card
    const changed = [missed, easy, ...fresh.slice(2)]
    expect(reviewQueue(changed, { batch }, now)).toEqual(fresh.slice(2, 4))
    expect(reviewQueue(changed, { batch }, missed.due)).toEqual([missed, ...fresh.slice(2, 4)])
    expect(reviewQueue(changed, {}, now)).toEqual(fresh.slice(2))
    expect(reviewQueue(changed, { practice: true }, now)).toEqual(changed)
    expect(reviewQueue(changed, { batch, practice: true }, now)).toEqual(changed)
  })
})
