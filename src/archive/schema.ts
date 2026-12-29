import { comparisonSchema } from '../lab/validation'
import { forecastSchema } from '../forecast/validation'
import { z } from './validation'
import type { Library, Note } from '../types'
import type { Figure } from '../recall/types'
import { maxSide } from '../figures'
const id = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,100}$/)
  .refine((v) => !(v in Object.prototype))
const time = z.number().nonnegative().max(8640000000000000)
const num = z.int().nonnegative()
const page = num.min(1)
const fraction = z.number().min(0).max(1)
const source = z.object({
  bookId: id,
  page,
  fraction: fraction.optional(),
  quote: z.string(),
  start: num.optional(),
  end: num.optional(),
  highlightId: id.optional(),
})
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
  descriptions: z
    .array(description)
    .refine((items) => new Set(items.map((x) => x.to)).size === items.length)
    .optional(),
  role: z.enum(['fleeting', 'reference', 'main']).optional(),
  filed: z.boolean().optional(),
  source: source.optional(),
  updated: time,
  created: time,
  pinned: z.boolean().optional(),
})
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
  highlights: { kind: 'list', schema: source.extend({ id, color: z.enum(['yellow', 'mint', 'rose']) }) },
  positions: { kind: 'positions', schema: z.tuple([id, point]) },
  comparison: { kind: 'value', schema: comparisonSchema, optional: true },
  forecast: { kind: 'value', schema: forecastSchema, optional: true },
  dailyNew: { kind: 'value', schema: num.max(999).nullable(), optional: true },
  noteHistory: { kind: 'list', schema: noteVersion, optional: true },
  boards: { kind: 'list', schema: board, optional: true },
  flow: { kind: 'value', schema: flow, optional: true },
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

export const latestVersion = 8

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
    data.boards ?? [],
  ]) {
    const seen = new Set<string>()
    for (const item of arr) {
      if (seen.has(item.id)) throw failure
      seen.add(item.id)
    }
  }
}

export function ordinaryVersion(data: Library, images: number) {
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
