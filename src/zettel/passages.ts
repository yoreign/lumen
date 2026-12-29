import { unified } from 'unified'
import parse from 'remark-parse'
import gfm from 'remark-gfm'
import { remarkStudyMath } from '../math/markdown'
import type { Library, Note } from '../types'
import type { Overlay } from '../context'
import { indexNotes, normalize, wiki } from '../links'
import { saveNote } from '../versions'

export type Passage = {
  text: string
  kind: string
  /** Only a complete, independent block has a replacement target. */
  span?: { start: number; end: number }
}
export type Extraction = { parent: Note; passage: Passage }

const parser = unified().use(parse).use(gfm).use(remarkStudyMath)
const labels: Record<string, string> = {
  paragraph: 'Paragraph',
  list: 'List',
  blockquote: 'Quote',
  heading: 'Heading',
  code: 'Code',
  table: 'Table',
}

/** Markdown can have blank lines inside a list or code fence. Use parser
 * offsets in the original string, before rendering links and math. */
export function passages(body: string): Passage[] {
  if (!body.trim()) return []
  const out: Passage[] = []
  const blocks = parser.parse(body).children
  const hasReferences = blocks.some((b) => b.type === 'definition' || b.type === 'footnoteDefinition')
  for (const block of blocks) {
    const start = block.position?.start.offset
    const end = block.position?.end.offset
    if (start === undefined || end === undefined || !labels[block.type]) continue
    const text = body.slice(start, end)
    if (!text.trim()) continue
    const replaceable =
      ['paragraph', 'blockquote', 'list', 'table'].includes(block.type) &&
      text === text.trim() &&
      (!start || body[start - 1] === '\n') &&
      (end === body.length || body[end] === '\n' || body[end] === '\r') &&
      !hasReferences
    out.push({
      kind: labels[block.type],
      text,
      span: replaceable ? { start, end } : undefined,
    })
  }
  return out.length ? out : [{ kind: 'Note', text: body }]
}

// Rendered text may omit formatting and identical phrases may occur more
// than once. A partial or ambiguous selection is always a non-destructive copy.
export function selectedPassage(body: string, selection: string, rendered = body): Passage | undefined {
  const text = selection.trim()
  if (!text) return undefined
  const unique = (content: string) => {
    const at = content.indexOf(text)
    return at >= 0 && content.indexOf(text, at + 1) < 0
  }
  if (unique(body) && unique(rendered)) {
    const full = passages(body).find((block) => block.text === text)
    if (full) return full
  }
  return { kind: 'Selection', text }
}

export function prepareIdea(parent: Note, passage: Passage): Extract<Overlay, { kind: 'note' }> {
  return {
    kind: 'note',
    draft: { body: passage.text, links: [parent.id], tags: parent.tags, source: parent.source },
    extraction: { parent, passage },
  }
}

export function replacement(origin: Extraction, title: string) {
  const { parent, passage } = origin
  const { span } = passage
  if (!span || parent.body.slice(span.start, span.end) !== passage.text) return
  return parent.body.slice(0, span.start) + '[[' + title + ']]' + parent.body.slice(span.end)
}

/** Both notes are published by one store write. The parent's prior text
 * and link descriptions go to ordinary note history on replacement. */
export function saveIdea(d: Library, origin: Extraction, child: Note, move: boolean): Library {
  const { parent } = origin
  const current = d.notes.find((n) => n.id === parent.id)
  if (!current || current !== parent || !child.body.trim()) return d
  const nextBody = move && replacement(origin, child.title)
  if (move && !nextBody) return d
  const note = { ...child, links: [...new Set([parent.id, ...child.links])] }
  if (!nextBody) return saveNote(d, undefined, note)
  // Keep the rationale attached to any wiki link that moved with the text.
  const { byName } = indexNotes(d.notes)
  const transferred = new Set(
    [...origin.passage.text.matchAll(wiki)].map(([, title]) => byName.get(normalize(title))?.id),
  )
  note.descriptions = parent.descriptions?.filter((desc) => transferred.has(desc.to))
  const withChild = saveNote(d, undefined, note)
  return saveNote(withChild, parent, { ...parent, body: nextBody, updated: child.updated })
}
