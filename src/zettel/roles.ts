import type { Overlay } from '../context'
import type { Note, NoteRole } from '../types'
import { normalize } from '../links'

export const roleNames: Record<NoteRole, string> = {
  main: 'Main note',
  reference: 'Reference entry',
  fleeting: 'Fleeting note',
}

export function roleOf(note: Pick<Note, 'role'>): NoteRole {
  return note.role ?? 'main'
}
export function isCapture(note: Pick<Note, 'role'>) {
  return roleOf(note) !== 'main'
}
export function inInbox(note: Pick<Note, 'role' | 'filed' | 'flagged'>) {
  return note.role === 'reference' ? !!note.flagged : note.role === 'fleeting' && !note.filed
}

export function titleFromText(text: string) {
  const first = text
    .trim()
    .split('\n', 1)[0]
    .replace(/^#+\s*/, '')
    .replace(/[\[\]]/g, '')
  const points = Array.from(first.slice(0, 172))
  if (points.length <= 85) return first.trim()
  // A complete thought is easier to recognize in a link than a cut-off
  // first line. Keep the learner's full words in the note body.
  const start = points.slice(0, 84).join('')
  const sentence = start.match(/^.{12,}?[.!?。！？](?=\s|$)/u)?.[0]
  const words = /\s/u.test(points[84]) ? start : start.replace(/\s+\S*$/, '')
  return sentence || (words.trim() || start.trim()) + '…'
}

export function captureTitle(text: string, names: Set<string>, fallback: string) {
  const base = titleFromText(text) || fallback
  let name = base
  for (let i = 2; names.has(normalize(name)); i++) name = base + ' (' + i + ')'
  return name
}

export function jot(): Extract<Overlay, { kind: 'note' }> {
  return { kind: 'note', draft: { role: 'fleeting' }, quick: true }
}

/** Keep the exact observation as context. The main idea starts in the
 * reader's own words, with a link and a copy of the original locator. */
export function develop(parent: Note, afterFile?: () => void): Extract<Overlay, { kind: 'note' }> {
  return {
    kind: 'note',
    draft: {
      links: parent.role === 'reference' ? [] : [parent.id],
      tags: [...parent.tags],
      source:
        parent.role === 'reference' && parent.source
          ? { ...parent.source, entryId: parent.id }
          : parent.source,
    },
    extraction: {
      parent,
      developing: true,
      afterFile,
      passage: {
        kind: roleNames[roleOf(parent)],
        text: parent.body.trim() || parent.source?.quote || parent.title,
      },
    },
  }
}
