import { unified } from 'unified'
import parse from 'remark-parse'
import gfm from 'remark-gfm'
import { remarkStudyMath } from '../math/markdown'
import type { Note } from '../types'
import type { Overlay } from '../context'
import { marker, replaceCitation, sourcesOf } from './references'

export type Passage = {
  text: string
  kind: string
  /** Only a complete, independent block has a replacement target. */
  span?: { start: number; end: number }
}
export type Extraction = { parent: Note; passage: Passage; developing?: boolean; afterFile?: () => void }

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
  const sources = sourcesOf(parent)
  let draft: Partial<Note> = {
    body: passage.text,
    links: [parent.id],
    tags: parent.tags,
    source: sources[0],
  }
  if (sources.length > 1) {
    draft.sources = sources
    const cited = new Set([...passage.text.matchAll(marker)].map((m) => Number(m[1]) - 1))
    // Without an inline citation the writer decides which sources apply.
    // Remove unused entries backwards so each original index stays valid.
    if (sources.some((_, i) => cited.has(i))) {
      for (let i = sources.length - 1; i >= 0; i--) if (!cited.has(i)) draft = replaceCitation(draft, i)
    }
  }
  return {
    kind: 'note',
    draft,
    extraction: { parent, passage },
  }
}

export { replacement, saveIdea } from './save'
