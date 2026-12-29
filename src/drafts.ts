import type { Note } from './types'
import type { Flashcard } from './recall/types'

type Draft = { key: string } & (
  { kind: 'note'; draft: Partial<Note> } | { kind: 'card'; draft: Partial<Flashcard> }
)
const name = 'lumen-tab-drafts-v1'
// Isolate half-written edits from the library and from other tabs. Closing the
// tab ends this recovery session. An in-memory fallback covers restricted storage.
let fallback: Draft[] | undefined
export function drafts(): Draft[] {
  if (fallback) return fallback
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(name) ?? '[]')
    return Array.isArray(data)
      ? data.filter((d) => d?.key && d.draft && ['card', 'note'].includes(d.kind))
      : []
  } catch {
    return []
  }
}
function store(next: Draft[]) {
  try {
    sessionStorage.setItem(name, JSON.stringify(next))
    fallback = undefined
  } catch {
    fallback = next
  }
}
export function hold(item: Draft) {
  store([item, ...drafts().filter((d) => d.key !== item.key)])
}
export function discard(key: string) {
  store(drafts().filter((d) => d.key !== key))
}
export function isDraftHeld(key: string) {
  return drafts().some((d) => d.key === key)
}
export function transientOnly() {
  return !!fallback
}
