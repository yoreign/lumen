import { z } from 'zod'
import type { Library } from './types'
const id = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,100}$/)
  .refine((v) => !(v in Object.prototype))
const time = z.number().nonnegative().max(8640000000000000)
const num = z.int().nonnegative()
const page = num.min(1)
const source = z.object({
  bookId: id,
  page,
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
  fraction: z.number().min(0).max(1),
  updated: time,
  bookmarks: z
    .array(z.object({ page, fraction: z.number().min(0).max(1), label: z.string() }))
    .optional(),
  cover: z
    .string()
    .regex(/^(\/cover-[0-2]\.webp|data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+)$/)
    .optional(),
})
const note = z.object({
  id,
  title: z.string(),
  body: z.string(),
  tags: z.array(z.string()),
  links: z.array(id),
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
const card = z.object({
  id,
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
})
const manifest = z.object({
  version: z.literal(1),
  sizes: z.array(num.positive().max(256 * 1024 * 1024)),
  data: z.object({
    books: z.array(book),
    notes: z.array(note),
    cards: z.array(card),
    logs: z.array(log),
    highlights: z.array(source.extend({ id, color: z.enum(['yellow', 'mint', 'rose']) })),
    positions: z.record(id, z.object({ x: z.number(), y: z.number() })),
    flow: z
      .object({
        noteId: id,
        step: num.max(4),
        draft: z.string(),
        started: time,
        link: id.optional(),
        rationale: z.string().optional(),
        resultId: id.optional(),
      })
      .optional(),
  }),
})
const magic = 'LUMEN-1\n'
const maxHeader = 128 * 1024 * 1024
/** A length-prefixed JSON manifest followed by the original files.
 * Blob slicing avoids loading a large book collection into JS memory. */
export async function exportBackup(data: Library, getBlob: (id: string) => Promise<Blob>) {
  const blobs = await Promise.all(data.books.map((b) => getBlob(b.id)))
  const header = new TextEncoder().encode(
    JSON.stringify({ version: 1, sizes: blobs.map((b) => b.size), data }),
  )
  if (header.length > maxHeader) throw Error('Library metadata exceeds 128 MiB.')
  const size = new DataView(new ArrayBuffer(4))
  size.setUint32(0, header.length)
  return new Blob([magic, size, header, ...blobs], { type: 'application/octet-stream' })
}

export async function parseBackup(blob: Blob) {
  const error = Error('Invalid or incomplete Lumen backup. Your library is unchanged.')
  if ((await blob.slice(0, magic.length).text()) !== magic || blob.size < 12) throw error
  const n = new DataView(await blob.slice(8, 12).arrayBuffer()).getUint32(0)
  if (n > maxHeader || 12 + n > blob.size) throw error
  let parsed
  try {
    parsed = manifest.parse(JSON.parse(await blob.slice(12, 12 + n).text()))
  } catch {
    throw error
  }
  const { data, sizes } = parsed
  if (sizes.length !== data.books.length || sizes.reduce((s, n) => s + n, 12 + n) !== blob.size)
    throw error
  for (const arr of [data.notes, data.books, data.logs, data.cards, data.highlights]) {
    if (new Set(arr.map((x) => x.id)).size !== arr.length) throw error
  }
  let start = 12 + n
  const files: Record<string, Blob> = {}
  for (const [index, b] of data.books.entries()) {
    if (b.page > b.pages) throw error
    const pdf = b.format === 'pdf'
    const file = blob.slice(
      start,
      start + sizes[index],
      pdf ? 'application/pdf' : 'application/epub+zip',
    )
    const intro = await file.slice(0, 1024).text()
    if (pdf ? !intro.includes('%PDF-') : !intro.startsWith('PK')) throw error
    files[b.id] = file
    start += file.size
  }
  return { data, files }
}
