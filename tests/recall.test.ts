import { DefaultScheduler } from 'ts-fsrs'
import { describe, expect, it } from 'vitest'
import { gradeCard, previewIntervals } from '../src/recall/fsrs'
import {
  createCard,
  dueCards,
  intervalLabel,
  isDue,
  nextDue,
  reviewQueue,
  tomorrow,
} from '../src/recall/scheduler'
import type { Flashcard, Grade } from '../src/recall/types'

const now = Date.parse('2026-04-02T10:00:00Z')
const minute = 60_000
const day = 1_440 * minute
const sample = createCard({ id: 'test', front: '2+2', back: '4', deck: 'Math' }, now)
const grades: Grade[] = [1, 2, 3, 4]

describe('spaced retrieval', () => {
  it('trims new cards and schedules them immediately', () => {
    const card = createCard({ front: '  Hello? ', back: ' There\n', deck: ' ' }, now)
    expect(card.front).toBe('Hello?')
    expect(card.back).toBe('There')
    expect(card.deck).toBe('General')
    expect(card.id).toBeTruthy()
    expect(card.due).toBe(now)
    expect(card.schedule).toBeUndefined()
  })

  it('previews exactly the same intervals as a committed grade', () => {
    const intervals = previewIntervals(sample, now)
    expect(intervals).toEqual({ 1: minute, 2: 5.5 * minute, 3: 10 * minute, 4: 8 * day })
    for (const grade of grades) {
      const result = gradeCard(sample, grade, now, 6500)
      expect(result.card.due - now).toBe(intervals[grade])
      expect(result.log).toMatchObject({
        cardId: sample.id,
        grade,
        elapsed: 6500,
        at: now,
        deck: 'Math',
      })
      expect(result.card.schedule?.reps).toBe(1)
      expect(result.card.schedule?.lastReviewAt).toBe(now)
    }
    expect(sample.schedule).toBeUndefined()
    expect(sample.due).toBe(now)
  })

  it('graduates a card, relearns a miss, and keeps source links and flags intact', () => {
    const source = { bookId: 'book', page: 2, quote: 'quote' }
    const linked = { ...sample, source, noteId: 'note', flagged: true }
    const learning = gradeCard(linked, 3, now).card
    const reviewing = gradeCard(learning, 3, learning.due).card
    const relearning = gradeCard(reviewing, 1, reviewing.due).card
    expect(learning.schedule?.state).toBe(1)
    expect(reviewing.schedule?.state).toBe(2)
    expect(relearning.schedule?.state).toBe(3)
    expect(relearning.schedule?.lapses).toBe(1)
    expect(relearning.due).toBe(reviewing.due + 10 * minute)
    expect(relearning).toMatchObject({ source, noteId: 'note', flagged: true })
  })

  it('matches the official FSRS-6 preset after every JSON round-trip', async () => {
    const scheduler = await DefaultScheduler({ version: 'FSRS-6', enableFuzz: false })
    let expected = scheduler.newCard({ now: new Date(now) })
    let actual = sample
    const sequence: Grade[] = [3, 3, 4, 1, 1, 2, 3, 4, 3, 1, 3, 2, 3, 3, 1, 1, 4, 1, 3, 1]
    for (const [index, grade] of sequence.entries()) {
      const at = actual.due + index * minute
      expected = scheduler.review({ card: expected, grade, now: new Date(at) }).card
      actual = JSON.parse(JSON.stringify(gradeCard(actual, grade, at).card))
      expect(actual.due).toBe(expected.dueAt.getTime())
      expect(actual.schedule).toMatchObject({
        stability: expected.stability,
        difficulty: expected.difficulty,
        reps: expected.reps,
        lapses: expected.lapses,
        state: expected.state,
        learningStep: expected.learningStep,
        scheduleStatus: expected.scheduleStatus,
        scheduledDays: expected.scheduledDays,
        lastReviewAt: at,
      })
    }
  })
})

describe('review queue', () => {
  const future = { ...sample, id: 'future', due: now + 1 }
  const suspended = { ...sample, id: 'suspended', suspended: true }
  const buried = { ...sample, id: 'buried', buriedUntil: now + 10 }
  const learning = gradeCard({ ...sample, id: 'learning', deck: 'Stats' }, 1, now - minute).card
  const reviewing = gradeCard({ ...sample, id: 'review' }, 4, now - 10 * day).card
  const cards: Flashcard[] = [sample, future, suspended, buried, reviewing, learning]
  it('serves due learning steps first and never serves suspended or buried cards', () => {
    expect(dueCards(cards, now)).toEqual([learning, reviewing, sample])
    expect(isDue(future, now)).toBe(false)
    expect(isDue(future, now + 1)).toBe(true)
    expect(isDue(buried, now + 10)).toBe(true)
    expect(isDue(suspended, now + 365 * day)).toBe(false)
    expect(nextDue(suspended)).toBe(Infinity)
    expect(nextDue({ ...buried, due: now + day })).toBe(now + day)
    expect(cards[0]).toBe(sample)
  })

  it('applies deck and ID filters together, with a separate off-schedule practice mode', () => {
    expect(reviewQueue(cards, { deck: 'Math' }, now)).toEqual([reviewing, sample])
    expect(reviewQueue(cards, { ids: ['learning', 'future'] }, now)).toEqual([learning])
    expect(reviewQueue(cards, { practice: true }, now)).toEqual([sample, future, reviewing, learning])
    expect(
      reviewQueue(cards, { deck: 'Math', practice: true, ids: ['future', 'learning'] }, now),
    ).toEqual([future])
    expect(reviewQueue(cards, { ids: [] }, now)).toEqual([])
  })

  it('buries until local midnight, even at a year boundary', () => {
    const end = new Date(2026, 11, 31, 23, 59, 59, 999)
    expect(tomorrow(end.getTime())).toBe(new Date(2027, 0, 1).getTime())
  })

  it('displays compact interval units', () => {
    expect([0, minute, 10 * minute, 60 * minute, day, 120 * day, 365 * day].map(intervalLabel)).toEqual([
      '<1m',
      '1m',
      '10m',
      '1h',
      '1d',
      '4mo',
      '1y',
    ])
  })
})
