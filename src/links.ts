import type { Note, Library } from './types'
export const normalize = (s: string) => s.trim().toLowerCase()
export const wiki = /\[\[([^\[\]\n]+)\]\]/g
export function related(n: Note, notes: Note[]) {
  const names = new Set([...n.body.matchAll(wiki)].map((m) => normalize(m[1])))
  return notes.filter((m) => n.id !== m.id && (n.links.includes(m.id) || names.has(normalize(m.title))))
}
export function graph(notes: Note[]) {
  const titles = new Map(notes.map((n) => [normalize(n.title), n.id]))
  const ids = new Set(notes.map((n) => n.id))
  const edges = new Map<string, [string, string]>()
  for (const n of notes) {
    const links = new Set([
      ...n.links,
      ...[...n.body.matchAll(wiki)].map((m) => titles.get(normalize(m[1]))),
    ])
    for (const id of links)
      if (id && ids.has(id) && id !== n.id) edges.set([n.id, id].sort().join('/'), [n.id, id])
  }
  return [...edges.values()]
}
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
      .map((n) => ({ ...n, links: n.links.filter((k) => k !== id) })),
    cards: d.cards.map((c) => (c.noteId === id ? { ...c, noteId: undefined } : c)),
    flow: d.flow?.noteId === id ? undefined : d.flow,
  }
}
export function suggestions(note: Note, notes: Note[]) {
  const terms = (n: Note) => new Set((n.title + ' ' + n.body).toLowerCase().match(/[\p{L}]{5,}/gu) ?? [])
  const base = terms(note)
  const skip = new Set([
    note.id,
    ...graph(notes)
      .filter((edge) => edge.includes(note.id))
      .flat(),
  ])
  return notes
    .filter((n) => !skip.has(n.id))
    .map((n) => {
      const shared = [...terms(n)].filter(
        (w) =>
          base.has(w) &&
          ![
            'which',
            'should',
            'would',
            'where',
            'other',
            'there',
            'their',
            'these',
            'about',
            'could',
            'after',
            'before',
            'check',
            'while',
            'using',
            'might',
          ].includes(w),
      )
      return { n, shared, score: shared.length + Number(n.tags.some((t) => note.tags.includes(t))) }
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
}
