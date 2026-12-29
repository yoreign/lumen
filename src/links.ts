import { rank, type SuggestionMode } from './discovery/rank'
import type { Note, Library, LinkDescription } from './types'
export const normalize = (s: string) => s.trim().toLowerCase()
export const wiki = /\[\[([^\[\]\n]+)\]\]/g
export function related(n: Note, notes: Note[]) {
  const names = new Set([...n.body.matchAll(wiki)].map((m) => normalize(m[1])))
  return notes.filter((m) => n.id !== m.id && (n.links.includes(m.id) || names.has(normalize(m.title))))
}
// Link topology is shared by Notes, Atlas, Flow and the command palette.
// Edits use immutable arrays, so each version can reuse its index safely.
function buildLinks(notes: Note[]) {
  const byName = new Map(notes.map((n) => [normalize(n.title), n]))
  const byId = new Map(notes.map((n) => [n.id, n]))
  const outgoing = new Map(notes.map((n) => [n.id, [] as Note[]]))
  const incoming = new Map(notes.map((n) => [n.id, [] as Note[]]))
  const adjacent = new Map(notes.map((n) => [n.id, new Set<string>()]))
  const edges = new Map<string, [string, string]>()
  const labels = new Map<string, LinkDescription>()
  for (const n of notes) {
    const links = new Set(n.links)
    for (const m of n.body.matchAll(wiki)) {
      const dest = byName.get(normalize(m[1]))
      if (dest) links.add(dest.id)
    }
    for (const d of n.descriptions ?? []) {
      if (links.has(d.to) && byId.has(d.to) && d.to !== n.id) labels.set(n.id + '/' + d.to, d)
    }
    for (const id of links) {
      const dest = byId.get(id)
      if (!dest || dest === n) continue
      outgoing.get(n.id)!.push(dest)
      incoming.get(id)!.push(n)
      adjacent.get(id)!.add(n.id)
      adjacent.get(n.id)!.add(id)
      edges.set([n.id, id].sort().join('/'), [n.id, id])
    }
  }
  return { byName, byId, outgoing, incoming, adjacent, labels, edges: [...edges.values()] }
}
const versions = new WeakMap<Note[], ReturnType<typeof buildLinks>>()
export function indexNotes(notes: Note[]) {
  let index = versions.get(notes)
  if (!index) {
    index = buildLinks(notes)
    versions.set(notes, index)
  }
  return index
}
export const graph = (notes: Note[]) => indexNotes(notes).edges
export function rename(notes: Note[], prev: Note | undefined, next: Note) {
  if (!prev) return [...notes, next]
  return notes.map((n) => {
    if (n.id === next.id) return next
    if (prev.title === next.title) return n
    const body = n.body.replace(wiki, (match, title: string) =>
      normalize(title) === normalize(prev.title) ? '[[' + next.title + ']]' : match,
    )
    return body === n.body ? n : { ...n, body }
  })
}
export function removeNote(d: Library, id: string) {
  const positions = { ...d.positions }
  delete positions[id]
  return {
    ...d,
    positions,
    notes: d.notes
      .filter((n) => n.id !== id)
      .map((n) => {
        if (!n.links.includes(id) && !n.descriptions?.some((d) => d.to === id)) return n
        return {
          ...n,
          links: n.links.filter((k) => k !== id),
          descriptions: n.descriptions?.filter((d) => d.to !== id),
        }
      }),
    cards: d.cards.map((c) => (c.noteId === id ? { ...c, noteId: undefined } : c)),
    flow: d.flow?.noteId === id ? undefined : d.flow,
    forecast: d.forecast?.active?.noteId === id ? { totals: d.forecast.totals } : d.forecast,
  }
}
// Reflection queries have no links. Avoid rebuilding the complete graph for
// a transient row each time the learner asks for related material in Flow.
export function suggestionIndex(notes: Note[], mode: SuggestionMode) {
  if (mode !== 'reflection') return indexNotes(notes)
  return { byId: new Map(notes.map((n) => [n.id, n])), adjacent: new Map<string, Set<string>>() }
}
export function recommendationPass(note: Note, notes: Note[], mode: SuggestionMode = 'top') {
  return rank(note, notes, suggestionIndex(notes, mode), mode)
}
export function suggestions(note: Note, notes: Note[], mode: SuggestionMode = 'top') {
  const pass = recommendationPass(note, notes, mode)
  let step = pass.next()
  while (!step.done) step = pass.next()
  return step.value
}
