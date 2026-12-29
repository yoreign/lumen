import { describe, expect, it } from 'vitest'
import { delayWindow, gradesThrough, recallByDelay } from '../src/recall/delays'
import type { Grade, ReviewLog } from '../src/recall/types'

const day = 86_400_000
const hour = day / 24
const now = new Date(2026, 10, 13, 18).getTime()
const start = new Date(2026, 9, 15).getTime()
function grade(cardId: string, at: number, grade: Grade, deck = 'Memory'): ReviewLog {
  return { id: [cardId, at, grade].join('-'), cardId, at, grade, deck, elapsed: 2000 }
}
function analyze(logs: ReviewLog[], time = now) {
  const window = delayWindow(logs, time)
  return recallByDelay(window, gradesThrough(window.entries, time))
}

describe('recall by delay', () => {
  it('does not invent outcomes for empty histories, introductions or a card without an earlier grade', () => {
    const snapshot = {
      distinct: 0,
      delayed: { attempts: 0, recalled: 0 },
      sooner: { attempts: 0, recalled: 0 },
      misses: new Map(),
    }
    expect(analyze([])).toEqual(snapshot)
    expect(
      analyze([
        { ...grade('a', now, 1), introduced: true },
        grade('b', now, 2),
        { ...grade('c', now, 3), introduced: false },
      ]),
    ).toEqual(snapshot)
  })

  it('uses the immediately preceding scheduled grade across deck moves and multiple short steps', () => {
    const logs = [
      grade('a', now - 6 * day, 3, 'Old title'),
      grade('a', now - 4 * day, 1, 'New title'),
      grade('a', now - 4 * day + 60_000, 3),
      grade('a', now - 3 * day, 1),
      grade('a', now - 2 * day, 1),
      grade('a', now, 2),
      grade('b', now - 2 * day, 1),
      grade('b', now - day, 3),
      grade('b', now, 4),
    ]
    const result = analyze(logs)
    expect(result.delayed).toEqual({ attempts: 5, recalled: 3 })
    expect(result.sooner).toEqual({ attempts: 2, recalled: 1 })
    expect(result.distinct).toBe(2)
    expect(result.misses).toEqual(new Map([['a', { at: now - 2 * day, gap: day, count: 2 }]]))
    const undone = analyze(logs.filter((_, i) => i !== 4))
    expect(undone.delayed).toEqual({ attempts: 4, recalled: 3 })
    expect(undone.misses.get('a')).toEqual({ at: now - 4 * day, gap: 2 * day, count: 1 })
  })

  it('anchors at the last earlier grade, includes the first local midnight, and never mutates input', () => {
    const logs = [
      grade('a', start, 1),
      grade('b', start - 1, 2),
      grade('a', start - day, 4),
      grade('b', start, 1),
      grade('b', start - 4 * day, 2),
      grade('a', start - 40 * day, 1),
      grade('old', start - 2 * day, 4),
      grade('old', start - 1, 1),
    ]
    const original = structuredClone(logs)
    const result = analyze(logs)
    expect(result.delayed).toEqual({ attempts: 1, recalled: 0 })
    expect(result.sooner).toEqual({ attempts: 1, recalled: 0 })
    expect(result.misses).toEqual(new Map([['a', { at: start, gap: day, count: 1 }]]))
    expect(logs).toEqual(original)
    expect(analyze(logs, new Date(2026, 10, 14).getTime())).toEqual(analyze([]))
  })

  it('respects the recorded order of tied grades and can move back and forth through the same day', () => {
    const logs = [
      grade('a', now, 1),
      grade('a', now, 4),
      grade('a', now - day, 3),
      grade('a', now + 1, 1),
      grade('b', now + day, 1),
      grade('b', now - day, 3),
    ]
    const snapshot = delayWindow(logs, now)
    expect(snapshot.entries).toHaveLength(5)
    const asOf = (time: number) => recallByDelay(snapshot, gradesThrough(snapshot.entries, time))
    expect(asOf(now).delayed).toEqual({ attempts: 1, recalled: 0 })
    expect(asOf(now).sooner).toEqual({ attempts: 1, recalled: 1 })
    expect(asOf(now + 1).sooner).toEqual({ attempts: 2, recalled: 1 })
    expect(asOf(now - 1).delayed.attempts).toBe(0)
    expect(asOf(now).misses.get('a')?.count).toBe(1)
    expect(analyze([logs[1], logs[0], ...logs.slice(2)]).misses.size).toBe(0)
    expect(analyze([logs[0], logs[3]], now - 1).sooner.attempts).toBe(0)
  })

  it('distinguishes 24 elapsed hours from a change of local date or UTC offset', () => {
    const spring = Date.parse('2026-03-08T11:00:00-04:00')
    const fall = Date.parse('2026-11-01T11:00:00-05:00')
    const march = analyze(
      [grade('a', Date.parse('2026-03-07T11:00:00-05:00'), 3), grade('a', spring, 1)],
      spring,
    )
    const november = analyze(
      [grade('a', Date.parse('2026-10-31T11:00:00-04:00'), 3), grade('a', fall, 1)],
      fall,
    )
    expect(march.sooner.attempts).toBe(1)
    expect(march.misses.size).toBe(0)
    expect(november.misses.get('a')?.gap).toBe(25 * hour)
  })

  it('a fresh introduction starts a new interval even if the same identifier was reused', () => {
    const logs = [
      grade('a', now - 200 * day, 4),
      { ...grade('a', now - day, 1), introduced: true },
      grade('a', now, 3),
    ]
    expect(analyze(logs).delayed).toEqual({ attempts: 1, recalled: 1 })
    expect(analyze(logs).misses.size).toBe(0)
  })

  it('retains a bounded slice of large archives, including just one anchor per recent card', () => {
    const logs = Array.from({ length: 100_000 }, (_, i) =>
      grade('c' + i, now - (i + 90) * hour - 30 * day, 3),
    )
    logs.push(grade('c50', now, 1), grade('c51', now, 3), grade('c51', now, 4))
    const window = delayWindow(logs, now)
    expect(window.anchors.size).toBe(2)
    expect(window.entries).toHaveLength(3)
    expect(recallByDelay(window, 3).delayed).toEqual({ attempts: 2, recalled: 1 })
  })
})
