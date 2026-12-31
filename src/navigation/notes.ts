import type { Note } from '../types'
import { inInbox, roleOf } from '../zettel/roles'

export const noteLists = ['inbox:', 'kind:main', 'kind:fleeting', 'kind:reference']

// A note can be reached from several lists. Keep its enclosing list in the
// history entry so Back, Forward, the sidebar and the list heading agree.
export function noteList(id: string, notes: Note[], from?: string) {
  if (noteLists.includes(id)) return id
  if (id.startsWith('tag:')) return id.toLowerCase()
  if (!id || !from || typeof from !== 'string') return ''
  const note = notes.find((item) => item.id === id)
  if (!note) return ''
  if (from === 'inbox:' && inInbox(note)) return from
  if (from.startsWith('tag:') && note.tags.includes(from.slice(4))) return from
  if (from !== 'kind:reference' && from === 'kind:' + roleOf(note)) return from
  return ''
}
