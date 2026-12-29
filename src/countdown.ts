// Timers belong to a tab. The saved deadline is independent of timer tick
// frequency, so a backgrounded browser can skip ticks without losing time.
export type Countdown = {
  minutes: number
  break: boolean
  remaining: number
  deadline: number | null
}
export const shortBreak = 5
const minute = 60_000

export function ready(minutes = 25, rest = false): Countdown {
  return { minutes, break: rest, remaining: (rest ? shortBreak : minutes) * minute, deadline: null }
}

export function duration(timer: Countdown) {
  return (timer.break ? shortBreak : timer.minutes) * minute
}

export function timeLeft(timer: Countdown, now: number) {
  if (timer.deadline === null) return timer.remaining
  return Math.min(timer.remaining, Math.max(0, timer.deadline - now))
}

export function pauseTimer(timer: Countdown, now: number): Countdown {
  return { ...timer, remaining: timeLeft(timer, now), deadline: null }
}

export function startTimer(timer: Countdown, now: number): Countdown {
  if (timer.deadline !== null) return timer
  const next = timer.remaining ? timer : ready(timer.minutes)
  return { ...next, deadline: now + next.remaining }
}

export function restoredTimer(raw: string | null): Countdown {
  try {
    const t = JSON.parse(raw ?? 'null') as Countdown
    if (
      t &&
      Number.isInteger(t.minutes) &&
      t.minutes >= 1 &&
      t.minutes <= 180 &&
      typeof t.break === 'boolean' &&
      Number.isInteger(t.remaining) &&
      t.remaining >= 0 &&
      t.remaining <= duration(t) &&
      (t.deadline === null || (Number.isSafeInteger(t.deadline) && t.deadline >= 0 && t.remaining > 0))
    )
      return t
  } catch {
    /* An interrupted or old setting can be replaced safely. */
  }
  return ready()
}

export function clockFace(seconds: number) {
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
}
