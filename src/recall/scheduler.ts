import {
  dateChrono,
  defineScheduler,
  schedulerDesiredRetentionMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerStatsMiddleware,
} from 'ts-fsrs'
import { FSRS6Model, FSRS6_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-6'
import { uid } from '../utils'
import type { Flashcard, Grade, ReviewBatch, ReviewLog, ReviewOptions } from './types'

/**
 * A single statically imported model keeps offline reviews synchronous.
 * These are the standard FSRS-6 policies, without randomized interval fuzz.
 */
const scheduler = defineScheduler({ model: FSRS6Model, chrono: dateChrono })
  .use(
    schedulerDesiredRetentionMiddleware,
    schedulerStatsMiddleware,
    schedulerScheduledDaysMiddleware,
    schedulerLearningStepsMiddleware,
    schedulerMaximumIntervalMiddleware,
    schedulerMonotonicIntervalMiddleware,
  )
  .create({
    config: {
      weights: [...FSRS6_DEFAULT_WEIGHTS],
      enableShortTerm: true,
      desiredRetention: 0.9,
      learningSteps: ['1m', '10m'],
      relearningSteps: ['10m'],
      numRelearningSteps: 1,
    },
  })

export function createCard(draft: Partial<Flashcard>, now = Date.now()): Flashcard {
  return {
    ...draft,
    id: draft.id ?? uid(),
    front: draft.front?.trim() ?? '',
    back: draft.back?.trim() ?? '',
    deck: draft.deck?.trim() || 'General',
    created: draft.created ?? now,
    updated: draft.updated ?? now,
    due: draft.due ?? now,
  }
}

function toSchedulerCard(card: Flashcard) {
  const dueAt = new Date(card.due)
  if (!card.schedule) return scheduler.newCard({ now: dueAt })
  return { ...card.schedule, dueAt, lastReviewAt: new Date(card.schedule.lastReviewAt) }
}

export function previewIntervals(card: Flashcard, now = Date.now()): Record<Grade, number> {
  const intervals = {} as Record<Grade, number>
  for (const item of scheduler.preview({ card: toSchedulerCard(card), now: new Date(now) })) {
    intervals[item.grade] = item.card.dueAt.getTime() - now
  }
  return intervals
}

export function gradeCard(
  card: Flashcard,
  grade: Grade,
  now = Date.now(),
  elapsed = 0,
): { card: Flashcard; log: ReviewLog } {
  const result = scheduler.review({ card: toSchedulerCard(card), now: new Date(now), grade })
  const { dueAt, lastReviewAt, ...memory } = result.card
  return {
    card: {
      ...card,
      schedule: { ...memory, lastReviewAt: lastReviewAt?.getTime() ?? now },
      updated: now,
      due: dueAt.getTime(),
      buriedUntil: undefined,
    },
    log: {
      id: uid(),
      cardId: card.id,
      deck: card.deck,
      at: now,
      grade,
      elapsed: Math.max(0, elapsed),
      introduced: !card.schedule,
    },
  }
}

export function nextDue(card: Flashcard) {
  return card.suspended ? Infinity : Math.max(card.due, card.buriedUntil ?? 0)
}

export function isDue(card: Flashcard, now = Date.now()) {
  return nextDue(card) <= now
}

/** Prioritize due learning steps, then reviews, then unseen cards. */
function priority(card: Flashcard) {
  if (!card.schedule) return 2
  return card.schedule.state === 2 ? 1 : 0
}

export function dueCards(cards: Flashcard[], now = Date.now()): Flashcard[] {
  return cards
    .filter((card) => isDue(card, now))
    .sort((a, b) => priority(a) - priority(b) || a.due - b.due)
}

export function canPractice(card: Flashcard, now = Date.now()) {
  return !card.suspended && (!card.buriedUntil || card.buriedUntil <= now)
}

export function reviewScope(cards: Flashcard[], options: ReviewOptions) {
  if (!options.deck && !options.ids) return cards
  const ids = options.ids && new Set(options.ids)
  return cards.filter(
    (card) => (!options.deck || card.deck === options.deck) && (!ids || ids.has(card.id)),
  )
}

/** dueCards places all scheduled cards before the first unseen one. */
export function planBatch(due: Flashcard[], { limit, newLimit }: ReviewBatch) {
  const firstNew = due.findIndex((card) => !card.schedule)
  const reviews = Math.min(limit, firstNew < 0 ? due.length : firstNew)
  const cards = due.slice(0, Math.min(limit, reviews + newLimit))
  return { cards, reviews, newCards: cards.length - reviews }
}

export function reviewQueue(cards: Flashcard[], options: ReviewOptions, now = Date.now()) {
  const selected = reviewScope(cards, options)
  if (options.practice) return selected.filter((card) => canPractice(card, now))
  const due = dueCards(selected, now)
  return options.batch ? planBatch(due, options.batch).cards : due
}

export function tomorrow(now = Date.now()) {
  const next = new Date(now)
  next.setHours(24, 0, 0, 0)
  return next.getTime()
}

export function intervalLabel(ms: number) {
  if (ms < 60_000) return '<1m'
  if (ms < 3_600_000) return Math.round(ms / 60_000) + 'm'
  if (ms < 86_400_000) return Math.round(ms / 3_600_000) + 'h'
  if (ms < 90 * 86_400_000) return Math.round(ms / 86_400_000) + 'd'
  if (ms < 365 * 86_400_000) return Math.round(ms / (30.44 * 86_400_000)) + 'mo'
  return Math.round((ms / (365.25 * 86_400_000)) * 10) / 10 + 'y'
}
