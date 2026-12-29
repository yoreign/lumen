import { describe, expect, it } from 'vitest'
import {
  clockFace,
  duration,
  pauseTimer,
  ready,
  restoredTimer,
  shortBreak,
  startTimer,
  timeLeft,
} from '../src/countdown'

describe('tab focus timer', () => {
  it('keeps millisecond precision across repeated pauses, resumes, and storage', () => {
    const running = startTimer(ready(3), 800)
    expect(timeLeft(running, 5000)).toBe(175800)
    const paused = pauseTimer(running, 4950)
    const restored = restoredTimer(JSON.stringify(paused))
    expect(timeLeft(restored, 1_000_000)).toBe(175850)
    const again = startTimer(restored, 1_000_000)
    expect(again.deadline).toBe(1_175_850)
    expect(timeLeft(again, 1_175_849)).toBe(1)
    expect(timeLeft(again, 2_000_000)).toBe(0)
    expect(startTimer(again, 1_100_000)).toBe(again)
  })
  it('can start a short break and return to the chosen focus length', () => {
    const rest = startTimer(ready(43, true), 100)
    expect(duration(rest)).toBe(shortBreak * 60000)
    const ended = pauseTimer(rest, 100 + duration(rest))
    const next = startTimer(ended, 1_000_000)
    expect(next).toEqual(startTimer(ready(43), 1_000_000))
  })
  it('bounds a clock jump and validates persisted fields independently', () => {
    const c = startTimer(ready(90), 300_000)
    expect(timeLeft(c, 290_000)).toBe(90 * 60000)
    for (const raw of [
      null,
      'nonsense',
      JSON.stringify({}),
      ...[
        { minutes: 181 },
        { minutes: 0 },
        { break: 2 },
        { remaining: -1 },
        { remaining: 9_000_000 },
        { deadline: 'soon' },
        { deadline: 3.5 },
      ].map((fields) => JSON.stringify({ ...c, ...fields })),
    ]) {
      expect(restoredTimer(raw)).toEqual(ready())
    }
    expect(restoredTimer(JSON.stringify(c))).toEqual(c)
  })
  it('displays the countdown at both ends of the duration range', () => {
    expect(clockFace(0)).toBe('00:00')
    expect(clockFace(65)).toBe('01:05')
    expect(clockFace(10800)).toBe('180:00')
  })
})
