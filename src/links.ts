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
  }
}
const ignored = new Set(
  'which should would where other there their these about could after before check while using might those because through every being between'.split(
    ' ',
  ),
)
const vocab = new WeakMap<Note, Set<string>>()
function terms(n: Note) {
  let result = vocab.get(n)
  if (!result) {
    result = new Set((n.title + ' ' + n.body.slice(0, 8192)).toLowerCase().match(/[\p{L}]{5,}/gu) ?? [])
    for (const word of ignored) result.delete(word)
    vocab.set(n, result)
  }
  return result
}
export type Suggestion = { n: Note; shared: string[]; score: number }
export function* recommendationPass(note: Note, notes: Note[]): Generator<void, Suggestion[]> {
  const base = terms(note)
  const skip = indexNotes(notes).adjacent.get(note.id)
  const best: Suggestion[] = []
  for (let i = 0; i < notes.length; i++) {
    if (i && i % 100 === 0) yield
    const n = notes[i]
    if (n === note || skip?.has(n.id)) continue
    const candidate = terms(n)
    const shared: string[] = []
    const [small, large] = base.size < candidate.size ? [base, candidate] : [candidate, base]
    for (const w of small) if (large.has(w)) shared.push(w)
    const score = shared.length + Number(n.tags.some((t) => note.tags.includes(t)))
    if (!score || (best.length === 3 && score <= best[2].score)) continue
    best.push({ n, shared, score })
    best.sort((a, b) => b.score - a.score)
    if (best.length > 3) best.pop()
  }
  return best
}
export function suggestions(note: Note, notes: Note[]) {
  const pass = recommendationPass(note, notes)
  let step = pass.next()
  while (!step.done) step = pass.next()
  return step.value
}
