import { normalize, removeNote, rename } from './links'
import { uid } from './utils'
import type { Library, Note, NoteVersion, Source } from './types'

const maxBytes = 6 * 1024 * 1024
const sizes = new WeakMap<NoteVersion, number>()

// Entries are immutable. Measure each once using its actual UTF-8 JSON size.
function remember(d: Library, event: Omit<NoteVersion, 'id' | 'at'>): NoteVersion[] {
  const newest = { ...event, at: Date.now(), id: uid() }
  const kept: NoteVersion[] = []
  let used = 2 // array delimiters
  for (const item of [newest, ...(d.noteHistory ?? [])]) {
    if (kept.length === 50) break
    const bytes = sizes.get(item) ?? new TextEncoder().encode(JSON.stringify(item)).length
    sizes.set(item, bytes)
    used += bytes + (kept.length ? 1 : 0)
    if (kept.length && used > maxBytes) break
    kept.push(item)
  }
  return kept
}

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((item, i) => item === b[i])
}

function sameSource(a?: Source, b?: Source) {
  return (
    a === b ||
    Boolean(
      a &&
      b &&
      a.bookId === b.bookId &&
      a.page === b.page &&
      a.quote === b.quote &&
      a.start === b.start &&
      a.end === b.end &&
      a.highlightId === b.highlightId,
    )
  )
}

export function sameContent(a: Note, b: Note) {
  return (
    a.title === b.title &&
    a.body === b.body &&
    sameSource(a.source, b.source) &&
    sameList(a.tags, b.tags) &&
    sameList(a.links, b.links)
  )
}

export function saveNote(d: Library, old: Note | undefined, note: Note): Library {
  const next = { ...d, notes: rename(d.notes, old, note) }
  if (old && !sameContent(old, note)) next.noteHistory = remember(d, { kind: 'edit', note: old })
  return next
}

export function setNoteLink(d: Library, from: string, to: string, linked = true): Library {
  const note = d.notes.find((n) => n.id === from)
  if (!note || note.links.includes(to) === linked) return d
  if (linked && (from === to || !d.notes.some((n) => n.id === to))) return d
  const links = linked ? [...note.links, to] : note.links.filter((id) => id !== to)
  return saveNote(d, note, { ...note, links, updated: Date.now() })
}

export function deleteNote(d: Library, id: string): Library {
  const note = d.notes.find((n) => n.id === id)
  if (!note) return d
  const noteHistory = remember(d, {
    kind: 'delete',
    note,
    incoming: d.notes.filter((n) => n.id !== id && n.links.includes(id)).map((n) => n.id),
    cards: d.cards.filter((c) => c.noteId === id).map((c) => c.id),
    position: d.positions[id],
  })
  return { ...removeNote(d, id), noteHistory }
}

export function restoredTitle(notes: Note[], { id, title }: Note, copy = false) {
  const current = !copy && notes.find((n) => n.id === id)
  const taken = new Set(notes.filter((n) => n !== current).map((n) => normalize(n.title)))
  if (!copy) {
    if (!taken.has(normalize(title))) return title
    if (current) return current.title
  }
  const label = copy ? 'copy' : 'restored'
  let candidate = title + ' (' + label + ')'
  for (let i = 2; taken.has(normalize(candidate)); i++) candidate = title + ' (' + label + ' ' + i + ')'
  return candidate
}

export function restoreVersion(d: Library, version: NoteVersion, copy = false) {
  const saved = version.note
  const current = copy ? undefined : d.notes.find((n) => n.id === saved.id)
  // An older edit may have been selected instead of the final deletion. Use
  // the latest deletion for the relationships that existed when it was removed.
  const deleted =
    !copy && !current
      ? (d.noteHistory?.find((v) => v.note.id === saved.id && v.kind === 'delete') ??
        (version.kind === 'delete' ? version : undefined))
      : undefined
  const valid = new Set(d.notes.map((n) => n.id))
  const now = Date.now()
  const note: Note = {
    ...saved,
    id: copy ? uid() : saved.id,
    title: restoredTitle(d.notes, saved, copy),
    created: copy ? now : (current?.created ?? saved.created),
    updated: now,
    pinned: copy ? false : (current ?? deleted?.note ?? saved).pinned,
    links: [...new Set(saved.links.filter((id) => id !== saved.id && valid.has(id)))],
  }
  const data = saveNote(d, current, note)
  if (deleted) {
    // Older edits may predate a rename. Retarget wiki links only when the
    // name at deletion hasn't since been claimed by another note.
    if (
      deleted.note.title !== note.title &&
      !d.notes.some((n) => normalize(n.title) === normalize(deleted.note.title))
    )
      data.notes = rename(data.notes, deleted.note, note)
    const incoming = new Set(deleted.incoming)
    const cards = new Set(deleted.cards)
    data.notes = data.notes.map((n) =>
      n.id !== note.id && incoming.has(n.id) && !n.links.includes(note.id)
        ? { ...n, links: [...n.links, note.id] }
        : n,
    )
    if (cards.size)
      data.cards = d.cards.map((c) => (!c.noteId && cards.has(c.id) ? { ...c, noteId: note.id } : c))
    if (deleted.position) data.positions = { ...d.positions, [note.id]: deleted.position }
  }
  return { data, note }
}
