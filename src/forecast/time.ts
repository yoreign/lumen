import { useEffect, useState } from 'react'
import { canOpen, lateAt, opensAt, type Check } from './model'

// The main clock updates every 15 seconds. Refresh exactly at the two
// boundaries as well, including when the dialog opens between ticks.
export function useCheckTime(c: Check | undefined, clock: number) {
  const [, refresh] = useState(0)
  const now = Date.now()
  const target =
    c && (c.phase === 'waiting' || c.phase === 'answering')
      ? !canOpen(c, now) && c.phase === 'waiting'
        ? opensAt(c)
        : lateAt(c)
      : undefined
  useEffect(() => {
    if (!target || target <= now) return
    const id = window.setTimeout(
      () => refresh((x) => x + 1),
      Math.max(0, Math.min(2147483647, target - Date.now())),
    )
    return () => clearTimeout(id)
  }, [target, clock, now >= (target ?? 0)])
  return now
}

export function when(ms: number) {
  return new Date(ms).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function elapsed(start: number, end: number) {
  const minutes = Math.floor((end - start) / 60000)
  return Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + (minutes % 60) + 'm' : '')
}
