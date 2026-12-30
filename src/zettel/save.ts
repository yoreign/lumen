import type { Library, Note } from '../types'
import type { Extraction } from './passages'
import { indexNotes, normalize, wiki } from '../links'
import { saveNote } from '../versions'
import { inInbox } from './roles'

export function replacement(origin: Extraction, title: string) {
  const { parent, passage } = origin
  const { span } = passage
  if (!span || parent.body.slice(span.start, span.end) !== passage.text) return
  return parent.body.slice(0, span.start) + '[[' + title + ']]' + parent.body.slice(span.end)
}

/** Both notes are published by one store write. The parent's prior text
 * and link descriptions go to ordinary note history on replacement. */
export function saveIdea(
  d: Library,
  origin: Extraction,
  child: Note,
  move: boolean,
  file = false,
): Library {
  const { parent } = origin
  const current = d.notes.find((n) => n.id === parent.id)
  if (!current || current !== parent || !child.body.trim()) return d
  const nextBody = move && replacement(origin, child.title)
  if (move && !nextBody) return d
  const note =
    parent.role === 'reference' && parent.source
      ? { ...child }
      : { ...child, links: [...new Set([parent.id, ...child.links])] }
  if (!nextBody) {
    const next = saveNote(d, undefined, note)
    return file && origin.developing && inInbox(parent)
      ? saveNote(next, parent, {
          ...parent,
          ...(parent.role === 'reference' ? { flagged: false } : { filed: true }),
          updated: child.updated,
        })
      : next
  }
  // Keep the rationale attached to any wiki link that moved with the text.
  const { byName } = indexNotes(d.notes)
  const transferred = new Set(
    [...origin.passage.text.matchAll(wiki)].map(([, title]) => byName.get(normalize(title))?.id),
  )
  note.descriptions = parent.descriptions?.filter((desc) => transferred.has(desc.to))
  const withChild = saveNote(d, undefined, note)
  return saveNote(withChild, parent, { ...parent, body: nextBody, updated: child.updated })
}
