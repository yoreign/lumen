import { starterCard } from '../seedContent'
import type { Flashcard, ReviewBatch, ReviewOptions } from './types'
export { createCard } from './create'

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

function newExample(card: Flashcard) {
  return !card.schedule && starterCard(card)
}

export function dueCards(cards: Flashcard[], now = Date.now()): Flashcard[] {
  // Compare starter content once per unseen card, before either daily or batch
  // limits. Keep due-time order and stable ties within each group.
  const ready: Flashcard[] = []
  const examples: Flashcard[] = []
  for (const card of cards) {
    if (!isDue(card, now)) continue
    if (newExample(card)) examples.push(card)
    else ready.push(card)
  }
  ready.sort((a, b) => priority(a) - priority(b) || a.due - b.due)
  return examples.length ? ready.concat(examples.sort((a, b) => a.due - b.due)) : ready
}

/** In a daily plan, new examples always form the last group. */
export function newExampleCount(due: Flashcard[]) {
  let first = due.length
  while (first && newExample(due[first - 1])) first--
  return due.length - first
}

export function canPractice(card: Flashcard, now = Date.now()) {
  return !card.suspended && (!card.buriedUntil || card.buriedUntil <= now)
}

export function reviewScope(cards: Flashcard[], options: ReviewOptions) {
  const skipExamples = options.skipNewExamples && !options.practice
  if (!options.deck && !options.ids && !skipExamples) return cards
  const ids = options.ids && new Set(options.ids)
  return cards.filter(
    (card) =>
      (!options.deck || card.deck === options.deck) &&
      (!ids || ids.has(card.id)) &&
      (!skipExamples || !newExample(card)),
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
