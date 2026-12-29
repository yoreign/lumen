import { nextDue, tomorrow } from './recall/scheduler'
import type { Flashcard } from './recall/types'

/** Scheduled cards only. New items enter via the daily allowance. */
export function laterToday(cards: Flashcard[], now: number) {
  const end = tomorrow(now)
  let count = 0
  let first = Infinity
  for (const card of cards) {
    if (!card.schedule) continue
    const at = nextDue(card)
    if (at <= now || at >= end) continue
    count++
    first = Math.min(first, at)
  }
  return { first, count }
}

export const shortTime = (time: number) =>
  new Date(time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
export function minutes(count: number) {
  const value = Math.max(1, Math.ceil(count / 3))
  return value <= 90
    ? value + ' min'
    : Math.floor(value / 60) + ' hr' + (value % 60 ? ' ' + (value % 60) + ' min' : '')
}
