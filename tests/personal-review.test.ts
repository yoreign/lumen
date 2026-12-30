import { describe, expect, it } from 'vitest'
import { advanceQueue, dailyPlan, planDue } from '../src/recall/daily'
import { gradeCard } from '../src/recall/fsrs'
import { createCard, dueCards, newExampleCount, reviewQueue, reviewScope } from '../src/recall/scheduler'
import { addExamples, seed } from '../src/seedContent'

const now = new Date(2026, 9, 21, 14).getTime()
const examples = seed().data.cards.map((card) => ({ ...card, due: now - 1000 }))
const mine = createCard(
  { id: 'mine', front: 'What does albedo measure?', back: 'Reflectivity', deck: 'Climate' },
  now,
)
const personal = { skipNewExamples: true }

describe('personal introductions in the daily queue', () => {
  it('gives a first card a slot ahead of the twelve examples before daily and short-review caps', () => {
    const cards = [...examples, mine]
    const before = structuredClone(cards)
    const plan = dailyPlan(cards, [], 5, now)
    expect(plan.cards).toEqual([mine, ...examples.slice(0, 4)])
    expect(plan).toMatchObject({ reserve: 8, newCards: 5, reviews: 0 })
    expect(newExampleCount(plan.cards)).toBe(4)
    expect(dailyPlan(cards, [], 1, now).cards).toEqual([mine])
    expect(dailyPlan(cards, [], null, now).cards).toEqual([mine, ...examples])
    expect(reviewQueue(cards, { batch: { limit: 5, newLimit: 1 } }, now)).toEqual([mine])
    expect(reviewQueue(cards, { allDue: true }, now)).toEqual([mine, ...examples])
    expect(cards).toEqual(before)
  })

  it('keeps due order and stable ties within personal and starter groups, also in sample-only libraries', () => {
    const older = { ...mine, id: 'older', due: now - 500 }
    const sameTime = { ...mine, id: 'same-time' }
    const early = { ...examples[2], due: now - 2000 }
    const samples = [examples[1], examples[0], early]
    const sorted = [early, ...samples.slice(0, 2)]
    expect(dailyPlan(samples, [], undefined, now).cards).toEqual(sorted)
    const mixed = dueCards([mine, ...samples, sameTime, older], now)
    expect(mixed).toEqual([older, mine, sameTime, ...sorted])
    expect(newExampleCount(mixed)).toBe(3)
  })

  it('keeps scheduled examples ahead of new material and honors the same daily allowance', () => {
    const learning = gradeCard(examples[0], 1, now - 60_000)
    const mature = gradeCard(examples[1], 4, now - 9 * 86_400_000)
    const cards = [examples[2], mature.card, mine, learning.card]
    const due = [learning.card, mature.card]
    const logs = [learning.log, mature.log]
    const full = dailyPlan(cards, logs, 1, now)
    expect(full).toMatchObject({ cards: due, newCards: 0, introduced: 1, reserve: 2 })
    expect(newExampleCount(full.cards)).toBe(0)
    expect(dailyPlan(cards, logs, 3, now).cards).toEqual([...due, mine, examples[2]])
    const selected = reviewQueue(cards, JSON.parse(JSON.stringify(personal)), now)
    expect(selected).toEqual([...due, mine])
    expect(planDue(selected, full.introduced, 1).cards).toEqual(due)
    expect(reviewQueue(cards, { batch: { limit: 5, newLimit: 1 } }, now)).toEqual(selected)
  })

  it('keeps earlier learning steps which become due during the personal session', () => {
    const step = gradeCard(examples[1], 1, now).card
    const cards = [examples[0], mine, step]
    expect(reviewScope(cards, personal)).toEqual([mine, step])
    expect(reviewQueue(cards, personal, now)).toEqual([mine])
    expect(advanceQueue([mine.id], cards, personal, step.due)).toEqual([step.id])
    expect(reviewQueue(cards, personal, step.due)).toEqual([step, mine])
  })

  it('keeps edits, flagged cards and user copies even if some fields match an example', () => {
    const changed = [
      { ...examples[0], front: 'My own question' },
      { ...examples[1], back: 'My own answer' },
      { ...examples[2], noteId: mine.id },
      { ...examples[3], source: undefined },
      { ...examples[4], deck: mine.deck },
      { ...examples[5], flagged: true },
      { ...examples[6], id: 'my-copy' },
    ]
    const cards = [examples[7], ...changed]
    expect(reviewQueue(cards, personal, now)).toEqual(changed)
    expect(dailyPlan(cards, [], changed.length, now).cards).toEqual(changed)
  })

  it('recognizes examples added around occupied note, book and card IDs without taking over those IDs', () => {
    const original = seed().data
    const user = { ...mine, id: original.cards[0].id }
    const { cards } = addExamples({ ...original, cards: [user] }).data
    expect(cards[1].id).not.toBe(user.id)
    expect(cards[1].noteId).not.toBe(original.cards[0].noteId)
    expect(reviewScope(cards, personal)).toEqual([user])
  })

  it('respects exact selections, unavailability and untracked practice order', () => {
    const sample = examples[0]
    const sameDeck = { ...mine, id: 'personal', deck: sample.deck }
    const cards = [
      sample,
      mine,
      sameDeck,
      { ...mine, id: 'buried', buriedUntil: now + 1 },
      { ...mine, id: 'suspended', suspended: true },
    ]
    expect(reviewQueue(cards, { deck: sample.deck }, now)).toEqual([sameDeck, sample])
    expect(reviewQueue(cards, { ids: [sample.id] }, now)).toEqual([sample])
    expect(reviewQueue(cards, personal, now)).toEqual([mine, sameDeck])
    expect(reviewQueue(cards, { practice: true }, now)).toEqual([sample, mine, sameDeck])
  })
})
