import { trial } from '../edition'
import { uid } from '../utils'
import type { Source } from '../types'
import type { ReviewOptions } from '../recall/types'

export type Visit = {
  noteList?: string
  target?: Source
  checkingSource?: boolean
  options?: ReviewOptions
}

// Browsers may restore history after the document is closed. In the
// trial, route IDs can include topic names, and visits can carry quotes
// and review selections. Keep the details inside this page.
const temporary = trial ? new Map<string, { hash: string; details: Visit }>() : undefined
export function visit(): Visit {
  const state = history.state
  return (temporary ? temporary.get(state?.trial)?.details : state) ?? {}
}

export function visitHash() {
  if (!temporary || location.hash !== '#trial') return location.hash
  // A history entry from a previous trial must never turn a practice
  // selection into a scheduled review after reloading the page.
  return temporary.get(history.state?.trial)?.hash ?? '#tour'
}

function entry(hash: string, details: Visit) {
  if (!temporary) return details
  const token = uid()
  temporary.set(token, { hash, details })
  return { trial: token }
}

export function pushVisit(hash: string, details: Visit = {}) {
  const state = { ...entry(hash, details), key: Date.now(), internal: true }
  history.pushState(state, '', temporary ? '#trial' : hash)
}

export function updateVisit(changes: Visit) {
  const hash = visitHash()
  const next = { ...visit(), ...changes }
  temporary?.delete(history.state?.trial)
  const state = { ...history.state, ...entry(hash, next) }
  if (temporary) history.replaceState(state, '', '#trial')
  else history.replaceState(state, '')
}
