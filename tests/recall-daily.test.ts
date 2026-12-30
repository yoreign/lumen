import { describe, expect, it } from 'vitest'
import { advanceQueue, dailyPlan, introducedToday } from '../src/recall/daily'
import { gradeCard } from '../src/recall/fsrs'
import { createCard, tomorrow } from '../src/recall/scheduler'

const at = new Date(2026, 11, 31, 19).getTime()
const day = 86_400_000
const minute = 60_000
const fresh = Array.from({ length: 25 }, (_, i) =>
  createCard({ id: 'c' + i, front: String(i), back: 'Answer', deck: 'Reading' }, at - minute),
)
const learning = gradeCard({ ...fresh[0], id: 'learning' }, 1, at - minute).card
const mature = gradeCard({ ...fresh[0], id: 'mature' }, 4, at - 9 * day).card

describe('daily workload', () => {
  it('plans 20 unseen by default after all due steps and reviews, excluding unavailable cards', () => {
    const cards = [
      ...fresh,
      mature,
      learning,
      { ...fresh[0], id: 'later', due: at + 1 },
      { ...fresh[1], id: 'suspended', suspended: true },
      { ...fresh[2], id: 'buried', buriedUntil: tomorrow(at) },
    ]
    const plan = dailyPlan(cards, [], undefined, at)
    expect(plan).toEqual({
      cards: [learning, mature, ...fresh.slice(0, 20)],
      reviews: 2,
      newCards: 20,
      reserve: 5,
      introduced: 0,
    })
    expect(cards[0]).toBe(fresh[0])
    expect(dailyPlan(cards, [], 0, at)).toEqual({
      cards: [learning, mature],
      reviews: 2,
      newCards: 0,
      reserve: 25,
      introduced: 0,
    })
    expect(dailyPlan(cards, [], null, at).cards).toEqual([learning, mature, ...fresh])
  })

  it('counts one introduction after a miss and relearning, across decks, deletions and undo', () => {
    const first = gradeCard({ ...fresh[0], deck: 'Other' }, 1, at)
    const second = gradeCard(first.card, 3, at + minute)
    const old = gradeCard(mature, 1, at)
    expect(first.log.introduced).toBe(true)
    expect(second.log.introduced).toBe(false)
    expect(old.log.introduced).toBe(false)
    const logs = [first.log, second.log, old.log]
    const selection = fresh.slice(1)
    expect(dailyPlan(selection, logs, 2, at + minute)).toEqual({
      cards: [selection[0]],
      newCards: 1,
      reviews: 0,
      reserve: 23,
      introduced: 1,
    })
    expect(dailyPlan(selection, [first.log], 2, at).introduced).toBe(1)
    expect(dailyPlan(selection, [], 2, at).newCards).toBe(2)
    expect(dailyPlan(selection, logs, 0, at + minute).newCards).toBe(0)
    expect(dailyPlan(selection, logs, null, at + minute).newCards).toBe(24)
  })

  it('uses local calendar boundaries for burials and introductions and handles unordered legacy logs', () => {
    const first = gradeCard(fresh[0], 1, at).log
    const midnight = tomorrow(at)
    const legacy = { ...first, introduced: undefined }
    const extra = { ...legacy, cardId: 'extra' }
    const logs = [
      legacy,
      { ...legacy, at: at + minute },
      extra,
      { ...extra, at: at - day },
      { ...legacy, cardId: 'tomorrow', at: midnight },
    ]
    expect(introducedToday(logs, midnight - 1)).toBe(1)
    expect(introducedToday(logs, midnight)).toBe(1)
    const buried = { ...fresh[1], buriedUntil: midnight }
    expect(dailyPlan([buried], [first], 1, midnight - 1).reserve).toBe(0)
    expect(dailyPlan([buried], [first], 1, midnight).cards).toEqual([buried])
  })

  it('allows unlimited scheduled reviews through when today’s new limit has been exceeded', () => {
    const reviews = Array.from({ length: 800 }, (_, i) => ({ ...mature, id: 'old-' + i }))
    const logs = fresh.slice(0, 3).map((card) => gradeCard(card, 4, at).log)
    const plan = dailyPlan([...fresh.slice(3), ...reviews], logs, 1, at)
    expect(plan.cards).toEqual(reviews)
    expect(plan).toMatchObject({ reviews: 800, newCards: 0, reserve: 22, introduced: 3 })
  })
})

describe('during a long session', () => {
  const later = { ...learning, id: 'later', due: at + minute }
  const relearning = gradeCard(mature, 1, at - 10 * minute).card
  const current = fresh[0]
  const cards = [current, fresh[1], learning, later, relearning]
  const queue = [current.id, fresh[1].id, learning.id]
  it('advances only after answering and brings each elapsed learning step forward once', () => {
    expect(advanceQueue(queue, cards, {}, at)).toEqual([learning.id, relearning.id, fresh[1].id])
    expect(advanceQueue(queue, cards, {}, at + minute)).toEqual([
      learning.id,
      relearning.id,
      later.id,
      fresh[1].id,
    ])
    expect(advanceQueue([learning.id], [learning], {}, at)).toEqual([])
    expect(advanceQueue([current.id], [current, later], {}, at)).toEqual([])
    expect(advanceQueue([current.id], [current, later], {}, at + minute)).toEqual([later.id])
  })
  it('keeps deck, status selection, practice and short review boundaries', () => {
    const active = queue.slice(0, 2)
    const scoped = [
      ...cards,
      { ...learning, id: 'buried', buriedUntil: tomorrow(at) },
      { ...learning, id: 'suspended', suspended: true },
      { ...learning, id: 'other', deck: 'Other' },
    ]
    expect(advanceQueue(active, scoped, { deck: 'Reading' }, at)).toEqual([
      learning.id,
      relearning.id,
      fresh[1].id,
    ])
    expect(
      advanceQueue(active, scoped, { deck: 'Reading', ids: [...active, 'other', learning.id] }, at),
    ).toEqual([learning.id, fresh[1].id])
    expect(advanceQueue(active, scoped, { practice: true }, at)).toEqual(active.slice(1))
    expect(advanceQueue(active, scoped, { batch: { limit: 5, newLimit: 2 } }, at)).toEqual(
      active.slice(1),
    )
  })
})
