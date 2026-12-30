import { dueCards, isDue, reviewScope, tomorrow } from './scheduler'
import type { Flashcard, ReviewLog, ReviewOptions } from './types'

/** A starting workload preference, independent of FSRS. Null means unlimited. */
export const DEFAULT_DAILY_NEW = 20

export function introducedToday(logs: ReviewLog[], now: number) {
  const start = new Date(now).setHours(0, 0, 0, 0)
  const end = tomorrow(start)
  const introduced = new Set<string>()
  const legacy = new Set<string>()
  for (const log of logs) {
    if (log.at < start || log.at >= end) continue
    if (log.introduced) introduced.add(log.cardId)
    else if (log.introduced === undefined) legacy.add(log.cardId)
  }
  // Before the flag existed, the first recorded grade identified a new card.
  // Check earlier days without assuming the imported logs are in date order.
  if (legacy.size) {
    for (const log of logs) if (log.at < start) legacy.delete(log.cardId)
    for (const id of legacy) introduced.add(id)
  }
  return introduced.size
}

export function newSlots(introduced: number, dailyNew: number | null = DEFAULT_DAILY_NEW) {
  return dailyNew === null ? Infinity : Math.max(0, dailyNew - introduced)
}

/** Input must be in scheduler order, with all unseen cards at the end. */
export function planDue(
  due: Flashcard[],
  introduced: number,
  dailyNew: number | null = DEFAULT_DAILY_NEW,
) {
  const firstNew = due.findIndex((card) => !card.schedule)
  const reviews = firstNew < 0 ? due.length : firstNew
  const newCards = Math.min(newSlots(introduced, dailyNew), due.length - reviews)
  const reserve = due.length - reviews - newCards
  const cards = reserve ? due.slice(0, reviews + newCards) : due
  return { cards, reviews, newCards, reserve, introduced }
}

/** Pass all logs, even when the candidate cards come from a single deck. */
export function dailyPlan(
  cards: Flashcard[],
  logs: ReviewLog[],
  dailyNew?: number | null,
  now = Date.now(),
) {
  return planDue(dueCards(cards, now), introducedToday(logs, now), dailyNew)
}

/**
 * The prompt stays fixed until the user answers. Then let elapsed learning
 * steps take priority, even for cards seen earlier in this session. The
 * current card has just been graded or buried, so ignore its pre-write state.
 * Short passes and practice deliberately keep their original size.
 */
export function advanceQueue(queue: string[], cards: Flashcard[], options: ReviewOptions, now: number) {
  const pending = queue.slice(1)
  if (options.practice || options.batch) return pending
  // Narrow to due steps first. A personal session needn't compare every
  // unseen card with starter material again after each answer.
  const elapsed = cards.filter(
    (card) =>
      card.id !== queue[0] &&
      (card.schedule?.state === 1 || card.schedule?.state === 3) &&
      isDue(card, now),
  )
  const learning = reviewScope(elapsed, options).sort((a, b) => a.due - b.due)
  if (!learning.length) return pending
  const priority = new Set(learning.map((card) => card.id))
  return [...priority, ...pending.filter((id) => !priority.has(id))]
}
