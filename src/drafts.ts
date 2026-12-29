import { uid } from './utils'
import type { Overlay } from './context'
import type { Store } from './store'
import type { Note, Library } from './types'
import type { Flashcard, CardDraft } from './recall/types'

type Draft = { key: string; original?: string } & (
  { kind: 'note'; draft: Partial<Note>; baseLinks?: string[] } | { kind: 'card'; draft: CardDraft }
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
function editorFields(item: Note | Flashcard) {
  return JSON.stringify(
    'body' in item
      ? [item.title, item.body, item.tags, item.source]
      : [item.front, item.back, item.deck, item.noteId, item.source, item.figure],
  )
}
export function hold(item: Draft, original?: Note | Flashcard) {
  if (original) item.original = editorFields(original)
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

// Resolve both the Edit button and New → Resume through one path. Only the
// fields in the editor come from a draft. An intervening pin, grade or flag
// belongs to the current library, and a deleted record resumes as a new one.
export function reopenDraft(request: Overlay, data: Library): Overlay {
  if (request.kind !== 'note' && request.kind !== 'card') return request
  const held = drafts().find(
    (d) =>
      d.kind === request.kind &&
      (request.resume ? d.key === request.resume : request.draft.id && d.draft.id === request.draft.id),
  )
  if (!held) return request
  const valid = new Set(data.notes.map((n) => n.id))
  if (held.kind === 'card') {
    const { front, back, deck, source, noteId, id, figure, imageData } = held.draft
    const existing = id ? data.cards.find((c) => c.id === id) : undefined
    return {
      kind: 'card',
      resume: held.key,
      draft: {
        ...existing,
        front,
        back,
        // Older tab drafts gave detached images a bare UUID. Replace that
        // key only when the draft still contains the original image bytes.
        figure:
          imageData && figure && !figure.id.startsWith('fig-')
            ? { ...figure, id: 'fig-' + uid() }
            : figure,
        imageData,
        deck,
        source,
        noteId: noteId && valid.has(noteId) ? noteId : undefined,
      },
    }
  }
  const { title, body, tags, links = [], source, id } = held.draft
  const existing = id ? data.notes.find((n) => n.id === id) : undefined
  // Treat connections as edits relative to the opening state. Preserve new
  // Atlas links without reviving links removed while the editor was closed.
  const base = new Set(held.baseLinks)
  const combined = new Set(existing?.links ?? [])
  for (const link of base) if (!links.includes(link)) combined.delete(link)
  for (const link of links) if (!existing || !base.has(link)) combined.add(link)
  return {
    kind: 'note',
    resume: held.key,
    draft: { ...existing, title, body, tags, source, links: [...combined].filter((k) => valid.has(k)) },
  }
}

function asNew(item: Draft): Draft {
  if (item.kind === 'note') {
    const { title, body, tags } = item.draft
    return { key: uid(), kind: 'note', draft: { title, body, tags } }
  }
  const { front, back, deck, figure, imageData } = item.draft
  // Only an image present in the draft can follow the text to a new library.
  const image = imageData && figure ? { figure: { ...figure, id: 'fig-' + uid() }, imageData } : {}
  return { key: uid(), kind: 'card', draft: { front, back, deck, ...image } }
}
// Preserve writing as independent drafts when a new library takes over.
export function detachDrafts() {
  store(drafts().map(asNew))
}

// A closed edit must never overwrite text changed elsewhere, including when a
// tab reopens after those changes. Pins, schedules and flags are not edits.
export function detachChangedEdits(next: Library) {
  const held = drafts()
  const checked = held.map((item) => {
    if (!item.original || !item.draft.id) return item
    const current = (item.kind === 'note' ? next.notes : next.cards).find((n) => n.id === item.draft.id)
    if (current && item.original === editorFields(current)) return item
    const copy = asNew(item)
    if (copy.kind === 'note' && copy.draft.title) copy.draft.title += ' (local draft)'
    return copy
  })
  const detached = held.some((item, i) => item !== checked[i])
  if (detached) store(checked)
  return detached
}

export function afterSave(library: Store, callback: () => void, waitForRetry = false) {
  const done = () => {
    const { status } = library.snapshot()
    if (status === 'saving' || (status === 'failed' && waitForRetry)) return
    unsubscribe()
    if (status === 'saved') callback()
  }
  const unsubscribe = library.subscribe(done)
  done()
}
export function finishDraft(library: Store, key: string, notify: () => void) {
  const before = JSON.stringify(drafts().find((d) => d.key === key))
  // Retry flushes the same in-memory changes. Clear their draft only when
  // committed, and leave any writing made since the original attempt alone.
  afterSave(
    library,
    () => {
      if (before && before !== JSON.stringify(drafts().find((d) => d.key === key))) return
      if (before) discard(key)
      notify()
    },
    true,
  )
}
