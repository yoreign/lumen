import { indexNotes, normalize, wiki } from '../links'
import { isMember } from '../maps/model'
import { samePassage } from '../passages'
import type { Library, Note } from '../types'
import { setNoteLink } from '../versions'

// Inspect the same graph the reader sees. A manual link and three mentions
// inside a single note still represent one referring note.
export function removalImpact(data: Library, note: Note) {
  const { notes, boards = [], cards, flow, forecast } = data
  const { id } = note
  const index = indexNotes(notes)
  const name = normalize(note.title)
  const incoming = index.incoming.get(id) ?? []
  const referring = new Set(incoming.map((n) => n.id))
  let titles = 0
  let captions = index.outgoing.get(id)?.filter((n) => index.labels.has(id + '/' + n.id)).length ?? 0
  const ownsTitle = index.byName.get(name)?.id === id
  for (const n of incoming) {
    if (index.labels.has(n.id + '/' + id)) captions++
    if (!ownsTitle) continue
    for (const [, title] of n.body.matchAll(wiki)) {
      if (normalize(title) === name) {
        titles++
        break
      }
    }
  }
  // A named map is also a Studio board. Count it once even when the same
  // note is a step, a pin and the synthesis. Never surface hidden evidence.
  let affected = 0
  let maps = 0
  for (const board of boards) {
    const step = isMember(board, id)
    if (step) maps++
    const cited = board.resultId && referring.has(board.resultId)
    if (
      step ||
      board.resultId === id ||
      board.items.some((pin) => pin.noteId === id || (cited && samePassage(pin.source, note.source)))
    )
      affected++
  }
  return {
    related: index.adjacent.get(id)?.size ?? 0,
    titles,
    redirects: titles > 0 && index.ambiguous.has(name),
    captions,
    cards: cards.filter((c) => c.noteId === id).length,
    boards: affected,
    maps,
    flow: flow?.noteId === id && flow.step < 4,
    second: flow?.link === id && flow.step < 4 && flow.noteId !== id,
    check: forecast?.active?.noteId === id,
  }
}

export function linkStatus(notes: Note[], from: string, to: string) {
  const { byId, adjacent, ambiguous } = indexNotes(notes)
  const a = byId.get(from)
  const b = byId.get(to)
  if (!a || !b || a === b) return 'unavailable'
  if (adjacent.get(from)?.has(to)) return 'connected'
  const first = normalize(a.title)
  const second = normalize(b.title)
  if (!first || !second || ambiguous.has(first) || ambiguous.has(second)) return 'ambiguous'
  return 'available'
}

export function linkPair(data: Library, from: string, to: string) {
  return linkStatus(data.notes, from, to) === 'available' ? setNoteLink(data, from, to) : data
}
