import { comparisonSchema } from '../lab/validation'
import { forecastSchema } from '../forecast/validation'
import { z } from './validation'
import { assignAddresses, isAddress, isMain } from '../zettel/branches'
import type { Library, Note } from '../types'
import type { Figure } from '../recall/types'
import { maxSide } from '../figures'
import { maxParts, sameParts, validParts } from '../passages'
import { colors } from '../marks'
const id = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,100}$/)
  .refine((v) => !(v in Object.prototype))
const time = z.number().nonnegative().max(8640000000000000)
const num = z.int().nonnegative()
const page = num.min(1)
const fraction = z.number().min(0).max(1)
const sourceFields = z.object({
  bookId: id,
  page,
  fraction: fraction.optional(),
  quote: z.string(),
  start: num.optional(),
  end: num.optional(),
  highlightId: id.optional(),
  entryId: id.optional(),
  parts: z
    .array(z.object({ page, start: num, end: num, quote: z.string() }))
    .min(2)
    .max(maxParts)
    .optional(),
})
const source = sourceFields.refine(validParts)
const book = z.object({
  id,
  title: z.string(),
  author: z.string(),
  format: z.enum(['pdf', 'epub']),
  pages: page,
  page,
  fraction,
  updated: time,
  shelves: z.array(z.string().min(1).max(120)).optional(),
  pinned: z.boolean().optional(),
  finished: z.boolean().optional(),
  opened: time.optional(),
  bookmarks: z.array(z.object({ page, fraction, label: z.string() })).optional(),
  cover: z
    .string()
    .regex(/^(\/cover-[0-2]\.webp|data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+)$/)
    .optional(),
})
const description = z.object({
  to: id,
  label: z.string().trim().min(1).max(60),
  reason: z.string().max(4000).optional(),
})
const note = z.object({
  id,
  title: z.string(),
  body: z.string(),
  question: z.string().max(4000).optional(),
  tags: z.array(z.string()),
  links: z.array(id),
  cardIds: z
    .array(id)
    .refine((xs) => new Set(xs).size === xs.length)
    .optional(),
  descriptions: z
    .array(description)
    .refine((items) => new Set(items.map((x) => x.to)).size === items.length)
    .optional(),
  role: z.enum(['fleeting', 'reference', 'main']).optional(),
  filed: z.boolean().optional(),
  flagged: z.boolean().optional(),
  sources: z.array(source).optional(),
  address: z.string().refine(isAddress).optional(),
  predecessor: id.optional(),
  source: source.optional(),
  updated: time,
  created: time,
  pinned: z.boolean().optional(),
})
const highlight = sourceFields
  .extend({
    id,
    color: z.enum([...colors, 'mint', 'rose']),
    hidden: z.boolean().optional(),
    style: z.literal('underline').optional(),
  })
  .refine(validParts)
const deletedEntry = z
  .object({
    id,
    at: time,
    note,
    highlight: highlight.optional(),
    bookTitle: z.string().optional(),
  })
  .refine(
    (x) =>
      x.note.role === 'reference' &&
      !!x.note.source &&
      (!x.note.source.entryId || x.note.source.entryId === x.note.id) &&
      (!x.highlight ||
        (x.note.source.highlightId === x.highlight.id &&
          x.note.source.bookId === x.highlight.bookId &&
          x.note.source.page === x.highlight.page &&
          sameParts(x.note.source, x.highlight) &&
          (!x.highlight.entryId || x.highlight.entryId === x.note.id))),
  )
const schedule = z.object({
  stability: z.number().positive(),
  difficulty: z.number().positive(),
  scheduledDays: num,
  learningStep: num,
  scheduleStatus: z.enum(['new', 'learning', 'review']),
  reps: num,
  lapses: num,
  state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  lastReviewAt: time,
})
const mask = z
  .object({
    x: fraction,
    y: fraction,
    w: fraction.positive(),
    h: fraction.positive(),
  })
  .refine(({ x, y, w, h }) => x + w <= 1.000001 && y + h <= 1.000001)
function figureKey(value: string) {
  return /^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.test(
    value,
  )
    ? 'fig-' + value
    : value
}
const figure = z.object({
  // A detached draft from the early v3 reader could have a bare UUID.
  // Preserve that image while moving it into the dedicated file namespace.
  id: id.transform(figureKey).refine((s) => s.startsWith('fig-')),
  width: page.max(maxSide),
  height: page.max(maxSide),
  masks: z.array(mask).max(40),
  description: z.string().max(500).optional(),
  cue: z.string().max(800).optional(),
})
const card = z.object({
  id,
  figure: figure.optional(),
  front: z.string(),
  back: z.string(),
  deck: z.string(),
  created: time,
  updated: time,
  due: time,
  schedule: schedule.optional(),
  suspended: z.boolean().optional(),
  buriedUntil: time.optional(),
  flagged: z.boolean().optional(),
  source: source.optional(),
  noteId: id.optional(),
})
const log = z.object({
  id,
  cardId: id,
  deck: z.string(),
  at: time,
  grade: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  elapsed: z.number().nonnegative(),
  introduced: z.boolean().optional(),
})
const point = z.object({ x: z.number(), y: z.number() })
const noteVersion = z.object({
  id,
  at: time,
  kind: z.enum(['edit', 'delete']),
  note,
  wikiTargets: z.array(z.tuple([z.string(), id])).optional(),
  incoming: z.array(id).optional(),
  incomingDescriptions: z.array(z.object({ from: id, description })).optional(),
  cards: z.array(id).optional(),
  position: point.optional(),
})
const evidence = z.object({
  id,
  lane: z.enum(['support', 'challenge', 'question']),
  title: z.string(),
  noteId: id.optional(),
  source: source.optional(),
  memo: z.string().optional(),
})
const structure = z.object({
  kind: z.enum(['hub', 'train']),
  showInConnections: z.boolean().optional(),
  premise: z.string().max(4000).optional(),
  steps: z
    .array(
      z.object({ noteId: id, reason: z.string().max(2000).optional(), level: num.max(5).optional() }),
    )
    .max(500)
    .refine((steps) => {
      // A deleted note keeps its place. Check the outline independently of live notes.
      const seen = new Set<string>()
      let previous = -1
      for (const { noteId, level = 0 } of steps) {
        if (seen.has(noteId) || level > previous + 1) return false
        seen.add(noteId)
        previous = level
      }
      return true
    }),
})
const board = z.object({
  id,
  title: z.string(),
  created: time,
  updated: time,
  items: z.array(evidence).refine((items) => new Set(items.map((i) => i.id)).size === items.length),
  structure: structure.optional(),
  draft: z.string(),
  first: z.string().optional(),
  recall: z.string().optional(),
  last: z.string().optional(),
  resultId: id.optional(),
  publication: z
    .object({
      response: z.string().max(40),
      material: z.string().max(40),
      includeOutline: z.boolean(),
    })
    .optional(),
  hidden: z.boolean().optional(),
})
const flow = z
  .object({
    noteId: id.optional(),
    passage: source.optional(),
    prompt: z.enum(['explain', 'apply', 'challenge']).optional(),
    first: z.string().optional(),
    title: z.string().optional(),
    laterQuestion: z.string().max(4000).optional(),
    step: num.max(4),
    draft: z.string(),
    started: time,
    link: id.optional(),
    rationale: z.string().optional(),
    resultId: id.optional(),
  })
  .refine((f) => Boolean(f.noteId) !== Boolean(f.passage?.quote.trim()))

// Property order is part of the v2–5 JSON format. The same ordering defines
// the v6+ field codes. Each schema validates one row, including in old files.
type Name = keyof Library | 'sizes'
type Definition = {
  kind: 'list' | 'positions' | 'value'
  optional?: boolean
  schema: z.ZodType
}
const shape: Record<Name, Definition> = {
  sizes: { kind: 'list', schema: num.positive().max(256 * 1024 * 1024) },
  books: { kind: 'list', schema: book },
  notes: { kind: 'list', schema: note },
  cards: { kind: 'list', schema: card },
  logs: { kind: 'list', schema: log },
  highlights: { kind: 'list', schema: highlight },
  positions: { kind: 'positions', schema: z.tuple([id, point]) },
  comparison: { kind: 'value', schema: comparisonSchema, optional: true },
  forecast: { kind: 'value', schema: forecastSchema, optional: true },
  dailyNew: { kind: 'value', schema: num.max(999).nullable(), optional: true },
  noteHistory: { kind: 'list', schema: noteVersion, optional: true },
  boards: { kind: 'list', schema: board, optional: true },
  flow: { kind: 'value', schema: flow, optional: true },
  deletedEntries: { kind: 'list', schema: deletedEntry, optional: true },
}
export type Field = Definition & { code: number; name: Name }
export const fields: Field[] = (Object.keys(shape) as Name[]).map((name, code) => ({
  name,
  code,
  ...shape[name],
}))

export function checkedRow(field: Field, row: unknown, failure: Error) {
  const result = field.schema.safeParse(row)
  if (!result.success) throw failure
  return result.data
}

// File order is part of the format. Books come first, then each distinct
// card image in its first appearance order. Older archives contain only books.
export function imageList(data: Library) {
  const images = new Map<string, Figure>()
  const books = new Set(data.books.map((b) => b.id))
  for (const { figure } of data.cards) {
    if (!figure) continue
    const key = figureKey(figure.id)
    const old = images.get(key)
    if (
      books.has(figure.id) ||
      books.has(key) ||
      (old && (old.id !== figure.id || old.width !== figure.width || old.height !== figure.height))
    )
      throw Error('Conflicting image references in library.')
    images.set(key, figure)
  }
  return [...images.values()]
}

export const latestVersion = 10

// A previous writer would drop the ranges and underline when re-exporting.
// Check historical and detached sources too, even if the original mark is gone.
function needsV10(data: Library) {
  const note = (n: Note) => !!n.source?.parts || n.sources?.some((s) => !!s.parts)
  const mark = (h: Library['highlights'][number]) =>
    !!h.parts || !!h.style || !['yellow', 'mint', 'rose'].includes(h.color)
  return (
    data.highlights.some(mark) ||
    data.notes.some(note) ||
    data.noteHistory?.some((v) => note(v.note)) ||
    data.deletedEntries?.some((x) => note(x.note) || (x.highlight && mark(x.highlight))) ||
    data.cards.some((c) => !!c.source?.parts) ||
    !!data.flow?.passage?.parts ||
    data.boards?.some((b) => b.items.some((i) => !!i.source?.parts))
  )
}

function needsV9(data: Library) {
  const marked = (n: Note) =>
    n.sources !== undefined ||
    n.cardIds !== undefined ||
    n.flagged !== undefined ||
    n.address !== undefined ||
    n.predecessor !== undefined ||
    n.source?.entryId !== undefined
  return (
    data.deletedEntries !== undefined ||
    data.notes.some(marked) ||
    data.noteHistory?.some((v) => marked(v.note)) ||
    data.highlights.some((h) => h.hidden !== undefined || h.entryId !== undefined) ||
    data.cards.some((c) => c.source?.entryId !== undefined) ||
    data.boards?.some(
      (b) =>
        b.structure?.showInConnections !== undefined ||
        b.items.some((i) => i.source?.entryId !== undefined),
    ) ||
    data.flow?.passage?.entryId !== undefined
  )
}

function needsV8(data: Library) {
  const marked = (note: Note) => note.role !== undefined || note.filed !== undefined
  return (
    data.notes.some(marked) ||
    data.noteHistory?.some(({ note }) => marked(note)) ||
    data.boards?.some((board) => board.structure !== undefined)
  )
}

// Validate both directions with the same rules. A downloadable backup must
// be restorable, including on a new profile with no previous attachments.
export function checkReferences(
  data: Library,
  version: number,
  files: number,
  images: number,
  failure: Error,
) {
  const active = data.forecast?.active
  if (
    (images && version < 3) ||
    (data.comparison && version < 4) ||
    (data.forecast && version < 5) ||
    (data.flow?.laterQuestion !== undefined && version < 7) ||
    (version < 8 && needsV8(data)) ||
    (version < 9 && needsV9(data)) ||
    (version < 10 && needsV10(data)) ||
    (data.noteHistory?.length ?? 0) > 50 ||
    (active && !data.notes.some((n) => n.id === active.noteId)) ||
    files !== data.books.length + images ||
    data.books.some((b) => b.page > b.pages)
  )
    throw failure
  for (const arr of [
    data.notes,
    data.books,
    data.logs,
    data.cards,
    data.highlights,
    data.noteHistory ?? [],
    data.deletedEntries ?? [],
    data.boards ?? [],
  ]) {
    const seen = new Set<string>()
    for (const item of arr) {
      if (seen.has(item.id)) throw failure
      seen.add(item.id)
    }
  }
  if (needsV9(data)) {
    const notes = new Map(data.notes.map((n) => [n.id, n]))
    const marks = new Map(data.highlights.map((h) => [h.id, h]))
    const removedMarks = new Set<string>()
    const retired = new Set<string>()
    for (const entry of data.deletedEntries ?? []) {
      if (notes.has(entry.note.id) || retired.has(entry.note.id)) throw failure
      retired.add(entry.note.id)
      if (entry.highlight) {
        if (marks.has(entry.highlight.id) || removedMarks.has(entry.highlight.id)) throw failure
        removedMarks.add(entry.highlight.id)
      }
    }
    const checkSource = (s: Note['source']) => {
      if (!s?.entryId) return
      const n = notes.get(s.entryId)
      if (n?.role !== 'reference' || n.source?.bookId !== s.bookId || n.source.page !== s.page)
        throw failure
    }
    for (const n of data.notes) {
      if (!isMain(n) && (n.address || n.predecessor || n.sources)) throw failure
      if (n.flagged !== undefined && n.role !== 'reference') throw failure
      if (n.role === 'reference' && n.source?.entryId && n.source.entryId !== n.id) throw failure
      // Older books can have more than one comment on a mark. Once a
      // highlight names an owner its locator must belong to that entry alone.
      if (n.role === 'reference' && n.source?.highlightId) {
        const mark = marks.get(n.source.highlightId)
        if (mark?.entryId && mark.entryId !== n.id) throw failure
        if (mark && !sameParts(mark, n.source)) throw failure
      }
      checkSource(n.source)
      if (n.sources) {
        if (
          !n.sources.length ||
          !n.source ||
          n.sources[0].entryId !== n.source.entryId ||
          n.sources[0].bookId !== n.source.bookId ||
          n.sources[0].page !== n.source.page ||
          n.sources[0].quote !== n.source.quote ||
          n.sources[0].start !== n.source.start ||
          n.sources[0].end !== n.source.end ||
          !sameParts(n.sources[0], n.source) ||
          n.sources[0].highlightId !== n.source.highlightId
        )
          throw failure
        const seen = new Set<string>()
        for (const s of n.sources) {
          checkSource(s)
          if (s.entryId && seen.has(s.entryId)) throw failure
          if (s.entryId) seen.add(s.entryId)
        }
      }
    }
    data.cards.forEach((c) => checkSource(c.source))
    const marked = new Set<string>()
    for (const h of data.highlights) {
      checkSource(h)
      if (!h.entryId) continue
      if (marked.has(h.entryId) || notes.get(h.entryId)?.source?.highlightId !== h.id) throw failure
      marked.add(h.entryId)
    }
    for (const board of data.boards ?? []) {
      for (const step of board.structure?.steps ?? []) {
        const n = notes.get(step.noteId)
        if (n && !isMain(n)) throw failure
      }
      board.items.forEach((item) => checkSource(item.source))
    }
    checkSource(data.flow?.passage)
    try {
      assignAddresses(data.notes)
    } catch {
      throw failure
    }
  }
}

export function ordinaryVersion(data: Library, images: number) {
  if (needsV10(data)) return 10
  if (needsV9(data)) return 9
  if (needsV8(data)) return 8
  // Readers through v6 silently strip custom questions in unfinished sessions.
  if (data.flow?.laterQuestion !== undefined) return 7
  // Older readers ignore fields they don't know. Mark records they would
  // partially restore as v5 so they decline the whole backup instead.
  const needsV5 =
    data.forecast ||
    data.books.some(
      (b) =>
        b.opened !== undefined ||
        b.finished !== undefined ||
        b.pinned !== undefined ||
        b.shelves !== undefined,
    ) ||
    data.notes.some((n) => n.question !== undefined) ||
    data.noteHistory?.some((h) => h.note.question !== undefined) ||
    data.boards?.some((b) => b.publication)
  return needsV5
    ? 5
    : data.comparison
      ? 4
      : images ||
          data.dailyNew !== undefined ||
          data.noteHistory ||
          data.boards ||
          data.notes.some((n) => n.descriptions?.length)
        ? 3
        : 2
}
