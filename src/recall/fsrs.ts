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
import type { Flashcard, Grade, ReviewLog } from './types'

/**
 * Load the model with the review screen. Grading then stays synchronous.
 * Desk and the reader only need queue rules, without the model.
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
