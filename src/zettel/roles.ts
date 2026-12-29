import type { Overlay } from '../context'
import type { Note, NoteRole } from '../types'
import { normalize } from '../links'

export const roleNames: Record<NoteRole, string> = {
  main: 'Main note',
  reference: 'Reference note',
  fleeting: 'Fleeting note',
}

export function roleOf(note: Pick<Note, 'role'>): NoteRole {
  return note.role ?? 'main'
}
export function isCapture(note: Pick<Note, 'role'>) {
  return roleOf(note) !== 'main'
}
export function inInbox(note: Pick<Note, 'role' | 'filed'>) {
  return isCapture(note) && !note.filed
}

export function captureTitle(text: string, names: Set<string>, fallback: string) {
  const first = text
    .trim()
    .split('\n', 1)[0]
    .replace(/^#+\s*/, '')
    .replace(/[\[\]]/g, '')
  const base = Array.from(first).slice(0, 85).join('').trim() || fallback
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
    draft: { links: [parent.id], tags: [...parent.tags], source: parent.source },
    extraction: {
      parent,
      developing: true,
      afterFile,
      passage: { kind: roleNames[roleOf(parent)], text: parent.body.trim() || parent.title },
    },
  }
}
