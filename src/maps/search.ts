import { isMain } from '../zettel/branches'
import type { MapBoard } from './workspace'
import type { Note } from '../types'

export type MapField = 'premise' | 'member' | 'reason' | 'topic'
export type MapMatch = { field: MapField; memberId?: string; excerpt: string }
const labels = { premise: 'Premise', member: 'Main note', reason: 'Why here', topic: 'Tag' }

// The searcher's folded offset is a hint for a short preview only. Navigation
// always uses the member ID, including after a rename or a change of order.
export function mapMatch(
  field: MapField,
  memberId: string | undefined,
  value: string,
  at: number,
): MapMatch {
  // Align the preview with collapsed spaces in multiline premises/reasons.
  // Titles from old archives can be much longer than a normal map field.
  if (value.length <= 16 * 1024) value = value.replace(/\s+/g, ' ')
  let start = Math.max(0, at - 20)
  if (start && /[\udc00-\udfff]/.test(value[start])) start--
  let end = start + 120
  if (end < value.length && /[\ud800-\udbff]/.test(value[end - 1])) end++
  const excerpt =
    (start ? '…' : '') +
    value.slice(start, end).replace(/\s+/g, ' ').trim() +
    (end < value.length ? '…' : '')
  return { field, memberId, excerpt }
}

export function mapHint(match: MapMatch) {
  return labels[match.field] + ' · ' + match.excerpt
}

// Evaluate readiness only when the user asks for alternate actions. Avoid
// building a graph of every note body just to find two live map members.
export function hasPair(board: MapBoard, notes: Note[]) {
  if (board.hidden || board.structure.steps.length < 2) return false
  const remaining = new Set(board.structure.steps.map((s) => s.noteId))
  let live = 0
  for (const note of notes) {
    if (isMain(note) && remaining.delete(note.id) && ++live === 2) return true
  }
  return false
}
