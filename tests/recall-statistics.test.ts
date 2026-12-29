import { describe, expect, it } from 'vitest'
import { createCard } from '../src/recall/scheduler'
import { forecast, recentReviews } from '../src/recall/statistics'
import type { Grade, ReviewLog } from '../src/recall/types'

const midnight = (day: number) => new Date(2026, 10, day).getTime()

function log(cardId: string, at: number, grade: Grade): ReviewLog {
  return { id: String(at) + cardId, deck: 'Memory', at, cardId, grade, elapsed: 1000 }
}

describe('review insights', () => {
  it('counts attempts and repeated misses across seven local calendar days', () => {
    const now = new Date(2026, 10, 4, 19).getTime()
    const history = recentReviews(
      [
        log('a', midnight(4), 1),
        log('b', midnight(4) + 10, 1),
        log('b', midnight(4) + 70_000, 2),
        log('a', midnight(-2), 1), // Exactly six days before today.
        log('b', midnight(-2) - 1, 1),
        log('c', midnight(1), 1),
        log('c', midnight(2), 1),
        log('d', midnight(5), 1),
      ],
      now,
    )
    expect(history.past.map((day) => day.count)).toEqual([1, 0, 0, 1, 1, 0, 3])
    expect(history.today).toHaveLength(3)
    expect(history.missedToday).toEqual(new Set(['a', 'b']))
    expect(history.repeated).toEqual(new Set(['a', 'c']))
  })

  it('removes an undone miss from repeated misses without removing the earlier attempt', () => {
    const initial = log('a', midnight(4), 1)
    const repeated = log('a', midnight(4) + 60_000, 1)
    expect(recentReviews([initial, repeated], midnight(4)).repeated.has('a')).toBe(true)
    const history = recentReviews([initial], midnight(4))
    expect(history.missedToday.has('a')).toBe(true)
    expect(history.repeated.size).toBe(0)
  })

  it('shows each active card once, folds overdue cards into today and respects burials', () => {
    const cards = [
      createCard({ due: midnight(1) }),
      createCard({ due: midnight(4) }),
      createCard({ due: midnight(3), buriedUntil: midnight(5) }),
      createCard({ due: midnight(4), suspended: true }),
      createCard({ due: midnight(8) }),
      createCard({ due: midnight(11) }),
    ]
    expect(forecast(cards, midnight(4)).map((day) => day.count)).toEqual([2, 1, 0, 0, 1, 0, 0])
  })
})
