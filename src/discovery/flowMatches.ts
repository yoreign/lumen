import type { Note } from '../types'
import { isMain } from '../zettel/branches'
import { samePassage } from '../passages'
import type { Material } from '../FlowMaterial'

// Search both sides of the comparison. A long answer must not crowd out
// the reference text from the scorer's first 8,192 characters.
export function reflectionQuery(
  material: Material,
  explanation: string,
  title: string | undefined,
  candidates: Note[],
  waiting?: string,
) {
  const reference = material.body.trim() || material.source?.quote || ''
  const query: Note = {
    // A slash is outside the persisted ID alphabet. This is only an
    // input to the local scanner and never a candidate for the editor.
    id: '/reflection',
    title: '',
    body: [
      title?.slice(0, 240),
      explanation.slice(0, 3750),
      material.note?.title.slice(0, 240),
      reference.slice(0, 3750),
    ]
      .filter(Boolean)
      .join('\n')
      .replace(/\[\[|\]\]/g, ' '),
    created: 0,
    updated: 0,
    tags: [],
    links: [],
  }
  const rows = candidates.filter(
    (n) =>
      isMain(n) &&
      n.id !== material.id &&
      n.id !== waiting &&
      // Studio can generate a source note solely to carry a citation.
      // Repeating the current quote offers no second idea.
      (n.body.trim() || !samePassage(n.source, material.source)),
  )
  // Discover resolves the starting row by ID in its worker. Include it
  // here as well as on the immediate path for a small library.
  rows.push(query)
  return { query, rows }
}
