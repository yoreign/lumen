import { rank, type SuggestionMode } from './discovery/rank'
import type { Note, Library, LinkDescription } from './types'
export const normalize = (s: string) => s.trim().toLowerCase()
export const wiki = /\[\[([^\[\]\n]+)\]\]/g
// Backslash-escaped brackets begin TeX, so quote ordinary text with
// Markdown character references when it must not become a link.
export function literal(text: string) {
  return text.replace(/\r\n?/g, '\n').replace(/[\[\]\\`_*~&<>$|]/g, (c) => '&#' + c.charCodeAt(0) + ';')
}
export function canUseWikiLink(title: string, notes: Note[]) {
  return (
    !!title.trim() && !/[\[\]\r\n]/.test(title) && !indexNotes(notes).ambiguous.has(normalize(title))
  )
}
export function wikiOrText(title: string, notes: Note[]) {
  return canUseWikiLink(title, notes) ? '[[' + title + ']]' : literal(title).replaceAll('\n', ' ')
}

function targetIds(note: Note, byName: Map<string, Note>) {
  const links = new Set(note.links)
  for (const [, name] of note.body.matchAll(wiki)) {
    const dest = byName.get(normalize(name))
    if (dest) links.add(dest.id)
  }
  return links
}
export function related(n: Note, notes: Note[]) {
  const targets = targetIds(n, indexNotes(notes).byName)
  return notes.filter((m) => n.id !== m.id && targets.has(m.id))
}
// Link topology is shared by Notes, Atlas, Flow and the command palette.
// Edits use immutable arrays, so each version can reuse its index safely.
function buildLinks(notes: Note[], allNames?: Map<string, Note>) {
  const byName = new Map<string, Note>()
  const ambiguous = new Set<string>()
  for (const n of notes) {
    const key = normalize(n.title)
    if (byName.has(key)) ambiguous.add(key)
    byName.set(key, n)
  }
  // Resolve a written name against the whole library before filtering by role.
  // Otherwise a duplicate title could turn a source into a link between ideas.
  const names = allNames ?? byName
  const byId = new Map(notes.map((n) => [n.id, n]))
  const outgoing = new Map(notes.map((n) => [n.id, [] as Note[]]))
  const incoming = new Map(notes.map((n) => [n.id, [] as Note[]]))
  const adjacent = new Map(notes.map((n) => [n.id, new Set<string>()]))
  const edges = new Map<string, [string, string]>()
  const labels = new Map<string, LinkDescription>()
  for (const n of notes) {
    const links = targetIds(n, names)
    if (allNames && n.predecessor) links.add(n.predecessor)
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
  return { byName, ambiguous, byId, outgoing, incoming, adjacent, labels, edges: [...edges.values()] }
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
const ideaIndexes = new WeakMap<Note[], ReturnType<typeof buildLinks>>()
export function indexIdeas(notes: Note[]) {
  let index = ideaIndexes.get(notes)
  if (!index) {
    index = buildLinks(
      notes.filter((n) => (n.role ?? 'main') === 'main'),
      indexNotes(notes).byName,
    )
    ideaIndexes.set(notes, index)
  }
  return index
}
export const graph = (notes: Note[]) => indexIdeas(notes).edges
export function rename(notes: Note[], prev: Note | undefined, next: Note) {
  if (!prev) return [...notes, next]
  // A legacy archive can contain names that compare equal. Only the
  // current owner may take its wiki references along. A deleted note
  // returning under an earlier name can also reclaim an unowned title.
  const name = normalize(prev.title)
  const changed = prev.title !== next.title
  const owner = changed ? indexNotes(notes).byName.get(name) : undefined
  const follow = changed && (!owner || owner.id === prev.id)
  const replacement = follow ? wikiOrText(next.title, notes) : ''
  return notes.map((n) => {
    if (n.id === next.id) return next
    if (!follow) return n
    const body = n.body.replace(wiki, (match, title: string) =>
      normalize(title) === name ? replacement : match,
    )
    if (body === n.body) return n
    if (!canUseWikiLink(next.title, notes) && !n.links.includes(next.id))
      return { ...n, body, links: [...n.links, next.id] }
    return { ...n, body }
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
  if (mode !== 'reflection') return indexIdeas(notes)
  return { byId: indexIdeas(notes).byId, adjacent: new Map<string, Set<string>>() }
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
