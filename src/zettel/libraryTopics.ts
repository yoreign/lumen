import type { Library, Note } from '../types'
import { normalizeTopics } from './topics'

export function normalizeNoteTopics(note: Note): Note {
  // Leave malformed records intact for the archive validator to reject.
  if (
    !note?.tags?.length ||
    !Array.isArray(note.tags) ||
    !note.tags.every((tag) => typeof tag === 'string')
  )
    return note
  const tags = normalizeTopics(note.tags)
  return tags === note.tags ? note : { ...note, tags }
}

function snapshot<T extends { note: Note }>(item: T): T {
  const note = normalizeNoteTopics(item.note)
  return note === item.note ? item : { ...item, note }
}

// Immutable arrays are also the store's change detector. Skip unchanged
// groups entirely and copy just the rows whose topics actually changed.
function changed<T>(items: T[], previous: T[] | undefined, normalize: (item: T) => T) {
  if (items === previous) return items
  let next = items
  // Recovery copies are prepended, so most records move by one position.
  const offset = previous ? previous.length - items.length : 0
  for (let i = 0; i < items.length; i++) {
    if (previous && (items[i] === previous[i] || (offset && items[i] === previous[i + offset]))) continue
    const item = normalize(items[i])
    if (item === items[i]) continue
    if (next === items) next = items.slice()
    next[i] = item
  }
  return next
}

/** Pass a previous library only when it has already been normalized. */
export function normalizeLibraryTopics(data: Library, previous?: Library): Library {
  const notes = changed(data.notes, previous?.notes, normalizeNoteTopics)
  const history = data.noteHistory && changed(data.noteHistory, previous?.noteHistory, snapshot)
  const deleted = data.deletedEntries && changed(data.deletedEntries, previous?.deletedEntries, snapshot)
  if (notes === data.notes && history === data.noteHistory && deleted === data.deletedEntries)
    return data
  const next = { ...data, notes }
  if (history) next.noteHistory = history
  if (deleted) next.deletedEntries = deleted
  return next
}
