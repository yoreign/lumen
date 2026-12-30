import { uid } from '../utils'
import type { Flashcard, ReviewBatch, ReviewOptions } from './types'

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
