import { comparisonSchema } from './lab/validation'
import { forecastSchema } from './forecast/validation'
import { z } from 'zod'
import type { Library } from './types'
import type { Figure } from './recall/types'
import { imageInfo, maxImageBytes, maxSide } from './figures'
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
const figure = z.object({
  // A detached draft from the early v3 reader could have a bare UUID.
  // Preserve that image while moving it into the dedicated file namespace.
  id: id
    .transform((value) =>
      /^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.test(
        value,
      )
        ? 'fig-' + value
        : value,
    )
    .refine((s) => s.startsWith('fig-')),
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
const board = z.object({
  id,
  title: z.string(),
  created: time,
  updated: time,
  items: z.array(evidence).refine((items) => new Set(items.map((i) => i.id)).size === items.length),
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
const manifest = z.object({
  version: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  sizes: z.array(num.positive().max(256 * 1024 * 1024)),
  data: z.object({
    books: z.array(book),
    notes: z.array(note),
    cards: z.array(card),
    logs: z.array(log),
    highlights: z.array(source.extend({ id, color: z.enum(['yellow', 'mint', 'rose']) })),
    positions: z.record(id, point),
    comparison: comparisonSchema.optional(),
    forecast: forecastSchema.optional(),
    dailyNew: num.max(999).nullable().optional(),
    noteHistory: z.array(noteVersion).max(50).optional(),
    boards: z.array(board).optional(),
    flow: z
      .object({
        noteId: id.optional(),
        passage: source.optional(),
        prompt: z.enum(['explain', 'apply', 'challenge']).optional(),
        first: z.string().optional(),
        title: z.string().optional(),
        step: num.max(4),
        draft: z.string(),
        started: time,
        link: id.optional(),
        rationale: z.string().optional(),
        resultId: id.optional(),
      })
      .refine((f) => Boolean(f.noteId) !== Boolean(f.passage?.quote.trim()))
      .optional(),
  }),
})
const maxHeader = 128 * 1024 * 1024
const format = { 1: 'LUMEN-1\n', 2: 'LUMEN-2\n', 3: 'LUMEN-3\n', 4: 'LUMEN-4\n', 5: 'LUMEN-5\n' }
const chunkSize = 2 ** 21
// The CRC-32 trailer detects accidental corruption during transfer or storage.
// It covers the manifest and every file. Treat backups as private, trusted input.
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1
  return i
})
type Progress = (fraction: number) => void
async function checksum(blob: Blob, progress?: Progress) {
  let crc = -1
  for (let start = 0; start < blob.size; start += chunkSize) {
    const chunk = new Uint8Array(await blob.slice(start, start + chunkSize).arrayBuffer())
    for (const byte of chunk) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8)
    progress?.((start + chunk.length) / blob.size)
  }
  return (crc ^ -1) >>> 0
}
function uint32(value: number) {
  const bytes = new DataView(new ArrayBuffer(4))
  bytes.setUint32(0, value)
  return bytes
}
// File order is part of the format. Books come first, then each distinct
// card image in its first appearance order. Older archives contain only books.
function imageList(data: Library) {
  const images = new Map<string, Figure>()
  const books = new Set(data.books.map((b) => b.id))
  for (const { figure } of data.cards) {
    if (!figure) continue
    const old = images.get(figure.id)
    if (books.has(figure.id) || (old && (old.width !== figure.width || old.height !== figure.height)))
      throw Error('Conflicting image references in library.')
    images.set(figure.id, figure)
  }
  return [...images.values()]
}
async function checkFigure(blob: Blob, figure: Figure) {
  const error = Error('Invalid card image. Your library is unchanged.')
  if (blob.size > maxImageBytes) throw error
  const info = await imageInfo(blob)
  if (info.width !== figure.width || info.height !== figure.height || info.type === 'image/webp')
    throw error
  return blob.slice(0, blob.size, info.type)
}
// Validate both directions with the same rules. A downloadable backup must
// be restorable, including on a new profile with no previous attachments.
function validateManifest(input: unknown, failure: Error) {
  const result = manifest.safeParse(input)
  if (!result.success) throw failure
  const { data, sizes, version } = result.data
  const images = imageList(data)
  const active = data.forecast?.active
  if (
    (images.length && version < 3) ||
    (data.comparison && version < 4) ||
    (data.forecast && version < 5) ||
    (active && !data.notes.some((n) => n.id === active.noteId)) ||
    sizes.length !== data.books.length + images.length ||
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
    if (new Set(arr.map((x) => x.id)).size !== arr.length) throw failure
  }
  return { ...result.data, images }
}
async function checkBook(file: Blob, format: 'pdf' | 'epub', failure: Error) {
  const intro = await file.slice(0, 1024).text()
  if (format === 'pdf' ? !intro.includes('%PDF-') : !intro.startsWith('PK')) throw failure
  return file
}
const bookError = () =>
  Error('A book file is missing or unreadable. Save a recovery copy to keep your other files.')

/** A length-prefixed JSON manifest followed by the original files. Keep only
 * one pending read on the live database and a small checksum window. */
export async function exportBackup(
  data: Library,
  getBlob: (id: string) => Promise<Blob>,
  progress?: Progress,
) {
  const images = imageList(data)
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
  const version = needsV5
    ? 5
    : data.comparison
      ? 4
      : images.length ||
          data.dailyNew !== undefined ||
          data.noteHistory ||
          data.boards ||
          data.notes.some((n) => n.descriptions?.length)
        ? 3
        : 2
  const blobs: Blob[] = []
  for (const book of data.books)
    blobs.push(await checkBook(await getBlob(book.id), book.format, bookError()))
  for (const figure of images) blobs.push(await checkFigure(await getBlob(figure.id), figure))
  const checked = validateManifest(
    { version, sizes: blobs.map((b) => b.size), data },
    Error('Invalid library metadata. Export a recovery copy before making further changes.'),
  )
  const header = new TextEncoder().encode(
    JSON.stringify({ version, sizes: checked.sizes, data: checked.data }),
  )
  if (header.length > maxHeader) throw Error('Library metadata exceeds 128 MiB.')
  const body = new Blob([format[version], uint32(header.length), header, ...blobs])
  return new Blob([body, uint32(await checksum(body, progress))], { type: 'application/octet-stream' })
}

export async function parseBackup(file: Blob, progress?: Progress) {
  const error = Error('Invalid or incomplete Lumen backup. Your library is unchanged.')
  const magic = await file.slice(0, 8).text()
  const version = ([1, 2, 3, 4, 5] as const).find((v) => magic === format[v])
  if (!version && /^LUMEN-[6-9]\n$/.test(magic))
    throw Error('This backup needs a newer Lumen release. Your library is unchanged.')
  if (!version || file.size < 16) throw error
  const blob = version >= 2 ? file.slice(0, -4) : file
  const n = new DataView(await blob.slice(8, 12).arrayBuffer()).getUint32(0)
  if (n > maxHeader || 12 + n > blob.size) throw error
  if (version >= 2) {
    const trailer = new DataView(await file.slice(-4).arrayBuffer()).getUint32(0)
    if ((await checksum(blob, progress)) !== trailer) throw error
  }
  let input: unknown
  try {
    input = JSON.parse(await blob.slice(12, 12 + n).text())
  } catch {
    throw error
  }
  const { data, sizes, images, version: declared } = validateManifest(input, error)
  if (declared !== version || sizes.reduce((sum, size) => sum + size, 12 + n) !== blob.size) throw error
  let start = 12 + n
  const files: Record<string, Blob> = {}
  for (const [index, b] of data.books.entries()) {
    const pdf = b.format === 'pdf'
    const file = blob.slice(
      start,
      start + sizes[index],
      pdf ? 'application/pdf' : 'application/epub+zip',
    )
    files[b.id] = await checkBook(file, b.format, error)
    start += file.size
  }
  for (const [index, figure] of images.entries()) {
    const size = sizes[data.books.length + index]
    files[figure.id] = await checkFigure(blob.slice(start, start + size), figure)
    start += size
  }
  return { data, files }
}

// Preserve every readable file in a recovery copy, even if another tab
// removed the rest. Keep questions, log entries and citation text intact.
export async function recoveryBackup(data: Library, getBlob: (id: string) => Promise<Blob>) {
  const available = new Map<string, Blob>()
  for (const book of data.books) {
    try {
      available.set(book.id, await checkBook(await getBlob(book.id), book.format, bookError()))
    } catch {
      /* Keep its citation text. */
    }
  }
  for (const figure of imageList(data)) {
    try {
      available.set(figure.id, await checkFigure(await getBlob(figure.id), figure))
    } catch {
      /* Preserve the prompt and answer. */
    }
  }
  const copy = {
    ...data,
    books: data.books.filter((b) => available.has(b.id)),
    cards: data.cards.map((c) =>
      c.figure && !available.has(c.figure.id) ? { ...c, figure: undefined } : c,
    ),
  }
  return exportBackup(copy, async (id) => available.get(id)!)
}
