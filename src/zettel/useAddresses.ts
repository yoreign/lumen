import { useSyncExternalStore } from 'react'

const key = 'lumen-show-addresses'
const listeners = new Set<() => void>()
let shown = false
function read() {
  try {
    shown = localStorage.getItem(key) === 'true'
  } catch {
    // Private browsing may disable storage. Keep this session's choice.
  }
}
function notify() {
  for (const fn of listeners) fn()
}
function storage(event: StorageEvent) {
  if (event.key === key || event.key === null) {
    read()
    notify()
  }
}
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function choose(value: boolean) {
  shown = value
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // The setting still applies to this session.
  }
  notify()
}
// Keep the cached preference current even on Desk, where no toggle is mounted.
read()
if (typeof window !== 'undefined') window.addEventListener('storage', storage)
export function useAddresses() {
  return [useSyncExternalStore(subscribe, () => shown), choose] as const
}
