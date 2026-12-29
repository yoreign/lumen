import { nextDue, tomorrow } from './scheduler'
import type { Flashcard, ReviewLog } from './types'

interface Day {
  day: number
  name: string
  count: number
}

/** Calendar days, including local daylight-saving changes. */
function week(start: number, offset: number): Day[] {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start)
    day.setDate(day.getDate() + index + offset)
    return {
      day: day.getTime(),
      name: day.toLocaleDateString(undefined, { weekday: 'short' }),
      count: 0,
    }
  })
}

function increment(days: Day[], time: number) {
  const day = new Date(time).setHours(0, 0, 0, 0)
  const bucket = days.find((item) => item.day === day)
  if (bucket) bucket.count++
}

export function recentReviews(logs: ReviewLog[], now: number) {
  const start = new Date(now).setHours(0, 0, 0, 0)
  const end = tomorrow(start)
  const past = week(start, -6)
  const today: ReviewLog[] = []
  const missedToday = new Set<string>()
  const missed = new Set<string>()
  const repeated = new Set<string>()

  for (const log of logs) {
    if (log.at < past[0].day || log.at >= end) continue
    increment(past, log.at)
    if (log.at >= start) today.push(log)
    if (log.grade !== 1) continue
    if (log.at >= start) missedToday.add(log.cardId)
    if (missed.has(log.cardId)) repeated.add(log.cardId)
    missed.add(log.cardId)
  }
  return { past, today, missedToday, repeated }
}

export function forecast(cards: Flashcard[], now: number) {
  const start = new Date(now).setHours(0, 0, 0, 0)
  const days = week(start, 0)
  for (const card of cards) {
    if (!card.suspended) increment(days, Math.max(start, nextDue(card)))
  }
  return days
}

export type RecentReviews = ReturnType<typeof recentReviews>
