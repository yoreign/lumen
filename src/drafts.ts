import { trial } from './edition'
import { uid } from './utils'
import { normalizeTopics } from './zettel/topics'
import { imageInfo, maxImageBytes } from './figures'
import type { Overlay } from './context'
import type { Store } from './store'
import type { Note, Library } from './types'
import type { MarkEdit } from './marks'
import type { Flashcard, CardDraft, Figure } from './recall/types'
import type { RecallOrigin } from './library/bookRecall'

// A book exercise holds its answer as note text so it can still be recovered
// on its own if the source is removed or the library is replaced.
export type BookAttempt = {
  bookId: string
  phase: 'write' | 'compare'
  query: string
  selected?: string
}

type Draft = { key: string; original?: string; imageKey?: string } & (
  | {
      kind: 'note'
      draft: Partial<Note>
      mark?: MarkEdit
      baseLinks?: string[]
      mapId?: string
      continueFrom?: string
      placement?: import('./maps/model').Placement
      recall?: BookAttempt
      bridge?: import('./maps/pair').PairThought
      claim?: Pick<Note, 'id' | 'created' | 'title'> & { cardId?: string }
      origin?: RecallOrigin
    }
  | { kind: 'card'; draft: CardDraft }
)
const name = 'lumen-tab-drafts-v1'
const imagePrefix = 'lumen-tab-figure-v1-'
type ReadImage = (id: string) => Promise<Blob>
// Only saved figures with a real edit need a copy. The token is private to
// this draft, independent of card and file IDs that a restore can reuse.
type Picture = {
  blob?: Promise<Blob | undefined>
  copying?: Promise<string | undefined>
  temporary?: string
}
const pictures = new Map<string, Picture>()

function storedImage(key: string) {
  try {
    const value = sessionStorage.getItem(imagePrefix + key)
    if (!value || value.length > 4 * Math.ceil(maxImageBytes / 3) + 32) return
    return /^data:image\/(?:png|jpeg);base64,[a-zA-Z0-9+/]+={0,2}$/.test(value) ? value : undefined
  } catch {
    return undefined
  }
}

async function originalImage(load: ReadImage, id: string) {
  try {
    return await load(id)
  } catch {
    return undefined
  }
}

async function encode(blob: Blob, figure: Figure) {
  if (!blob.size || blob.size > maxImageBytes) return
  const { width, height, type } = await imageInfo(blob)
  if (width !== figure.width || height !== figure.height || type === 'image/webp') return
  // Preserve the exact compressed file. Drawing a JPEG again would lose detail.
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reader.onabort = () => reject()
    reader.readAsDataURL(blob.slice(0, blob.size, type))
  })
}

function copyImage(key: string, picture: Picture, figure: Figure) {
  if (picture.copying) return picture.copying
  const copy = async () => {
    const blob = await picture.blob
    if (pictures.get(key) !== picture) return
    const url = picture.temporary ?? (blob && (await encode(blob, figure)))
    if (!url || pictures.get(key) !== picture) return
    try {
      sessionStorage.setItem(imagePrefix + key, url)
      pictures.delete(key)
    } catch {
      // A large image can exceed the tab quota. Keep editing possible in
      // memory, and require a successful retry before replacing the library.
      picture.temporary = url
      picture.blob = undefined
    }
    return url
  }
  picture.copying = copy()
    .catch(() => undefined)
    .finally(() => {
      picture.copying = undefined
    })
  return picture.copying
}

export async function draftFigure(key: string) {
  const item = heldDrafts().find((d) => d.key === key)
  if (item?.kind !== 'card' || !item.imageKey || !item.draft.figure) return
  const picture = pictures.get(item.imageKey)
  return picture ? copyImage(item.imageKey, picture, item.draft.figure) : storedImage(item.imageKey)
}

// Wait for only the images that could be lost by a library replacement. A
// missing token on reload cannot authorize a lookup in a different library.
export async function protectDraftFigures(load: ReadImage): Promise<boolean> {
  for (const item of drafts()) {
    if (item.kind !== 'card' || !item.draft.figure || item.draft.imageData) continue
    if (!item.imageKey) return false
    const picture = pictures.get(item.imageKey)
    if (picture) {
      if (!picture.blob && !picture.temporary && item.draft.id && item.original)
        picture.blob = originalImage(load, item.draft.figure.id)
      await copyImage(item.imageKey, picture, item.draft.figure)
    }
  }
  // Recheck the current list in case a second edit arrived while reading.
  if (fallback) store(fallback, fallback)
  return drafts().every(
    (item) =>
      item.kind !== 'card' ||
      !item.draft.figure ||
      (!fallback && !!(item.draft.imageData || (item.imageKey && storedImage(item.imageKey)))),
  )
}
// Isolate half-written edits from the library and from other tabs. Closing the
// tab ends this recovery session. An in-memory fallback covers restricted storage.
let fallback: Draft[] | undefined
function heldDrafts(): Draft[] {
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
// Submitted copies remain recoverable on reload until IndexedDB commits.
// They are not unfinished edits. Reopening the same note starts from the
// current in-memory version, which may have normalized fields or new links.
const submitted = new Map<string, { content: string | undefined; imageKey?: string }>()
function inProgress(item: Draft) {
  const pending = submitted.get(item.key)
  return !!pending && pending.content === JSON.stringify(item)
}
export function drafts(): Draft[] {
  return heldDrafts().filter((item) => !inProgress(item))
}
export function hasOpenEdit(id: string) {
  return drafts().some((d) => d.kind === 'note' && d.draft.id === id)
}

// Margin writing can change this count without opening or closing a dialog.
// Expose just the number, so typing in a draft doesn't rerender the shell.
let count: number | undefined
const listeners = new Set<() => void>()
export function draftCount() {
  return (count ??= drafts().length)
}
export function watchDraftCount(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
function recount(items: Draft[]) {
  const next = submitted.size ? items.filter((item) => !inProgress(item)).length : items.length
  if (next === count) return
  count = next
  for (const listener of listeners) listener()
}

function store(next: Draft[], before: Draft[]) {
  try {
    sessionStorage.setItem(name, JSON.stringify(next))
    fallback = undefined
  } catch {
    fallback = next
  }
  for (const { imageKey } of before) if (imageKey) releaseImage(imageKey, next)
  recount(next)
}
function releaseImage(key: string, held = heldDrafts()) {
  if (held.some((item) => item.imageKey === key)) return
  for (const pending of submitted.values()) if (pending.imageKey === key) return
  pictures.delete(key)
  try {
    sessionStorage.removeItem(imagePrefix + key)
  } catch {
    // Storage may be unavailable for this tab.
  }
}
function editorFields(item: Note | Flashcard) {
  return JSON.stringify(
    'body' in item
      ? [
          item.title,
          item.body,
          normalizeTopics(item.tags),
          item.source,
          ...(item.sources ? [item.sources] : []),
          ...(item.predecessor ? [item.predecessor] : []),
          ...(item.question ? [item.question] : []),
          ...(item.role && item.role !== 'main' ? [{ role: item.role }] : []),
        ]
      : [item.front, item.back, item.deck, item.noteId, item.source, item.figure],
  )
}
// Session drafts saved before topics became lowercase can still belong to
// the exact same note. Compare every other field without any conversion.
function matchesOriginal(original: string, current: Note | Flashcard) {
  const expected = editorFields(current)
  if (original === expected) return true
  if (!('body' in current)) return false
  try {
    const fields = JSON.parse(original)
    if (!Array.isArray(fields) || !Array.isArray(fields[2])) return false
    fields[2] = normalizeTopics(fields[2])
    return JSON.stringify(fields) === expected
  } catch {
    return false
  }
}
export function hold(item: Draft, original?: Note | Flashcard, load?: ReadImage) {
  if (original) item.original = editorFields(original)
  if (item.kind === 'note' && item.draft.tags) {
    const tags = normalizeTopics(item.draft.tags)
    if (tags !== item.draft.tags) item = { ...item, draft: { ...item.draft, tags } }
  }
  const held = heldDrafts()
  if (item.kind === 'card' && item.draft.figure) {
    const figure = item.draft.figure
    const previous = held.find((other) => other.key === item.key)
    if (previous?.kind === 'card' && previous.imageKey && previous.draft.figure?.id === figure.id) {
      // A resumed editor can display the data URL. Keep those bytes out of
      // the draft list that is serialized after every keystroke.
      item.imageKey = previous.imageKey
      item.draft = { ...item.draft, imageData: undefined }
    } else if (
      !item.draft.imageData &&
      original &&
      'figure' in original &&
      original.figure?.id === figure.id
    ) {
      item.imageKey = uid()
      const picture: Picture = {}
      pictures.set(item.imageKey, picture)
      if (load) {
        picture.blob = originalImage(load, figure.id)
        void copyImage(item.imageKey, picture, figure)
      }
    }
  }
  store([item, ...held.filter((d) => d.key !== item.key)], held)
}
export function discard(key: string) {
  const held = heldDrafts()
  const others = held.filter((d) => d.key !== key)
  const pending = submitted.get(key)?.content
  // Cancel only discards the current edit. Restore the earlier submitted
  // value if a second edit replaced it before its write could be retried.
  if (pending) others.unshift(JSON.parse(pending) as Draft)
  store(others, held)
}
export function isDraftHeld(key: string) {
  return drafts().some((d) => d.key === key)
}
export function transientOnly() {
  return trial || !!fallback || [...pictures.values()].some((p) => !!p.temporary)
}

// Resolve both the Edit button and New → Resume through one path. Only the
// fields in the editor come from a draft. An intervening pin, grade or flag
// belongs to the current library, and a deleted record resumes as a new one.
type EditorRequest = Extract<Overlay, { kind: 'note' | 'card' }>
export function reopenDraft(request: EditorRequest, data: Library): EditorRequest
export function reopenDraft(request: Overlay, data: Library): Overlay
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
    const { front, back, deck, source, noteId, id, figure, selection } = held.draft
    const imageData = held.imageKey
      ? (pictures.get(held.imageKey)?.temporary ?? storedImage(held.imageKey))
      : held.draft.imageData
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
        selection,
        withholdCoach: request.kind === 'card' ? request.draft.withholdCoach : undefined,
        noteId: noteId && valid.has(noteId) ? noteId : undefined,
      },
    }
  }
  const { title, body, question, tags, links = [], source, id, role } = held.draft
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
    // A missing anchor or map needs an explicit choice in the editor. Never
    // silently turn a continuation into an append or a standalone save.
    mapId:
      held.continueFrom || data.boards?.some((b) => b.id === held.mapId && b.structure)
        ? held.mapId
        : undefined,
    continueFrom: held.continueFrom,
    placement: held.placement,
    draft: {
      ...existing,
      title,
      body,
      role: role ?? existing?.role,
      // Filing belongs to the current capture type. A deliberate type change
      // reopens the inbox, including after dismissing and resuming an edit.
      filed: role && role !== existing?.role ? undefined : existing?.filed,
      question,
      tags: tags && normalizeTopics(tags),
      source,
      sources: held.draft.sources,
      predecessor: existing ? existing.predecessor : held.draft.predecessor,
      links: [...combined].filter((k) => valid.has(k)),
    },
  }
}

// Detaching a new note must not discard the learner's own placement text.
// This remains an editable draft until they choose to save it.
export function detachedBody(body: string, reason: string) {
  return reason.trim() ? [body, reason].filter(Boolean).join('\n\n') : body
}

function asNew(item: Draft): Draft {
  if (item.kind === 'note') {
    const { title, question, tags, role } = item.draft
    const body = item.placement
      ? detachedBody(item.draft.body ?? '', item.placement.reason)
      : item.draft.body
    return {
      key: uid(),
      kind: 'note',
      draft: { title, body, question, tags, role: role === 'reference' ? 'fleeting' : role },
    }
  }
  const { front, back, deck, figure, imageData } = item.draft
  // Never look up this figure by its old ID again. Even if its bytes are
  // unavailable, keep masks and clues for explicit reattachment.
  return {
    key: uid(),
    kind: 'card',
    imageKey: item.imageKey,
    draft: {
      front,
      back,
      deck,
      figure: figure && { ...figure, id: 'fig-' + uid() },
      imageData,
    },
  }
}
// Used only after the user explicitly replaces this library with an empty one.
// A failed replacement leaves this tab's text and temporary images untouched.
export function clearStudyDrafts() {
  const before = heldDrafts()
  submitted.clear()
  store([], before)
  pictures.clear()
  try {
    sessionStorage.removeItem(name)
  } catch {
    // Restricted browser storage already uses the in-memory copy.
  }
}

// Preserve writing as independent drafts when a new library takes over.
export function detachDrafts() {
  const held = heldDrafts()
  store(held.map(asNew), held)
}

function savedClaim(data: Library, item: Draft) {
  if (item.kind !== 'note' || !item.claim || item.bridge?.output !== 'main') return false
  const { claim, bridge } = item
  const note = data.notes.find((n) => n.id === claim.id)
  if (
    !note ||
    note.created !== claim.created ||
    note.title !== claim.title ||
    typeof bridge.answer !== 'string' ||
    note.body !== bridge.answer.trim() ||
    note.links.length !== 2 ||
    note.links[0] !== bridge.first ||
    note.links[1] !== bridge.second ||
    typeof bridge.question !== 'string' ||
    note.question !== (bridge.makeCard ? bridge.question.trim() : undefined)
  )
    return false
  if (bridge.addToMap) {
    const board = data.boards?.find((b) => b.id === bridge.boardId)
    if (!board?.structure?.steps.some((step) => step.noteId === note.id)) return false
  }
  if (!bridge.makeCard) return true
  const card = data.cards.find((c) => c.id === claim.cardId)
  return (
    card?.created === claim.created &&
    card.noteId === note.id &&
    card.front === note.question &&
    card.back === note.body
  )
}

// One write can commit while the next one fails, so the tab may be
// interrupted before finishDraft sees "saved". Check the durable startup
// snapshot only. A reused ID alone cannot clear an attempt.
export function recoverDrafts(data: Library) {
  const before = heldDrafts()
  const remaining = before.filter((item) => !savedClaim(data, item))
  if (remaining.length !== before.length) store(remaining, before)
  detachChangedEdits(data)
}

// A closed edit must never overwrite text changed elsewhere, including when a
// tab reopens after those changes. Pins, schedules and flags are not edits.
export function detachChangedEdits(next: Library) {
  const held = heldDrafts()
  const checked = held.map((item) => {
    if (!item.original || !item.draft.id || inProgress(item)) return item
    const current = (item.kind === 'note' ? next.notes : next.cards).find((n) => n.id === item.draft.id)
    if (current && matchesOriginal(item.original, current)) return item
    const copy = asNew(item)
    if (copy.kind === 'note' && copy.draft.title) copy.draft.title += ' (local draft)'
    return copy
  })
  const detached = held.some((item, i) => item !== checked[i])
  if (detached) store(checked, held)
  return detached
}

function whenSettled(library: Store, callback: (saved: boolean) => void, waitForRetry: boolean) {
  const done = () => {
    const { status } = library.snapshot()
    if (status === 'saving' || (status === 'failed' && waitForRetry)) return
    unsubscribe()
    callback(status === 'saved')
  }
  const unsubscribe = library.subscribe(done)
  done()
}

export function afterSave(library: Store, callback: () => void, waitForRetry = false) {
  whenSettled(
    library,
    (saved) => {
      if (saved) callback()
    },
    waitForRetry,
  )
}

export function finishDraft(library: Store, key: string, notify: () => void) {
  let before = heldDrafts()
  let item = before.find((d) => d.key === key)
  // A book reuses a single key for every new margin draft, including when
  // the previous one was submitted from the full editor. Keep that earlier
  // recovery copy independently until its own write actually commits.
  if (item?.kind === 'note' && key.startsWith('margin-')) {
    key = 'submitted-' + uid()
    const snapshot = { ...item, key }
    const next = before.map((draft) => (draft === item ? snapshot : draft))
    store(next, before)
    before = next
    item = snapshot
  }
  const attempt = { content: JSON.stringify(item), imageKey: item?.imageKey }
  const previous = submitted.get(key)
  submitted.set(key, attempt)
  recount(before)
  if (previous?.imageKey) releaseImage(previous.imageKey)
  whenSettled(
    library,
    (saved) => {
      // A second submission can reuse the same editor key. An older save
      // must never clear the newer draft, including through a retry.
      if (submitted.get(key) !== attempt) return
      submitted.delete(key)
      if (attempt.imageKey) releaseImage(attempt.imageKey)
      const held = heldDrafts()
      if (!saved || attempt.content !== JSON.stringify(held.find((d) => d.key === key))) {
        recount(held)
        return
      }
      if (attempt.content) discard(key)
      notify()
    },
    true,
  )
}
