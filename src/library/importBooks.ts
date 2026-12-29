import { inspectBook } from '../reader/import'
import type { Book } from '../types'

export const maxFiles = 100
const MiB = 1024 * 1024
// IDs can recur in restored backups. Object identity only reuses a size
// while the same immutable book remains loaded in this workspace.
const sizes = new WeakMap<Book, number>()
// A few WebKit storage modes require the full set of buffers for a write.
export const maxSelection = (nativeFiles: boolean) => (nativeFiles ? 1024 : 256) * MiB

export function fileSize(size: number) {
  if (size < 1024) return size + ' B'
  if (size < MiB) return Math.ceil(size / 1024) + ' KiB'
  if (size === 1024 * MiB) return '1 GiB'
  return Math.ceil((size / MiB) * 10) / 10 + ' MiB'
}

// A size match narrows the comparison. Only a full byte match establishes
// identity, including when two editions share a title, name and cover.
export async function sameFile(a: Blob, b: Blob, signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted()
  if (a.size !== b.size) return false
  async function compare(start: number, end: number) {
    signal.throwIfAborted()
    const [left, right] = await Promise.all([
      a.slice(start, end).arrayBuffer(),
      b.slice(start, end).arrayBuffer(),
    ])
    signal.throwIfAborted()
    if (left.byteLength !== end - start || right.byteLength !== end - start)
      throw new Error('A file changed while Lumen was checking it. Choose it again.')
    const x = new Uint8Array(left)
    const y = new Uint8Array(right)
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false
    return true
  }
  // PDFs often share a long prefix and differ only near the end. Compare
  // the edges first, then read every remaining byte in bounded pieces.
  const head = Math.min(16384, a.size)
  const tail = Math.max(head, a.size - 16384)
  if (!(await compare(0, head))) return false
  if (tail < a.size && !(await compare(tail, a.size))) return false
  for (let start = head; start < tail; start += MiB)
    if (!(await compare(start, Math.min(tail, start + MiB)))) return false
  return true
}

export type ImportItem = {
  file: File
  index: number
  book: Book
  copyOf?: number
  existing?: Book
}
export type ImportRow = ImportItem | { file: File; index: number; error: string }
export type ImportResult = { rows: ImportRow[]; unchecked: number }
export type Progress = { phase: 'files' | 'library'; name: string; current: number; total: number }

export const isBook = (row: ImportRow): row is ImportItem => 'book' in row
export const isCopy = (item: ImportItem) => !!item.existing || item.copyOf != null

/** The parser owns at most one open document. The queue keeps file handles,
 * small cover thumbnails and metadata, never whole decoded documents. */
export async function inspectFiles(
  files: File[],
  books: Book[],
  getBlob: (id: string) => Promise<Blob>,
  signal: AbortSignal,
  progress: (value: Progress) => void,
): Promise<ImportResult> {
  if (files.length > maxFiles) throw new Error('Choose up to ' + maxFiles + ' files at a time.')
  const rows: ImportRow[] = []
  // Each group contains identical files. Use one representative when the
  // same book is selected repeatedly or compared to the existing library.
  const groups = new Map<number, ImportItem[][]>()
  const pending = new Map<Book['format'], number>()
  for (const [index, file] of files.entries()) {
    signal.throwIfAborted()
    progress({ phase: 'files', current: index + 1, total: files.length, name: file.name })
    try {
      const book = await inspectBook(file)
      signal.throwIfAborted()
      const item: ImportItem = { index, file, book }
      const peers = groups.get(file.size) ?? []
      for (const group of peers) {
        if (await sameFile(group[0].file, file, signal)) {
          item.copyOf = group[0].index
          group.push(item)
          break
        }
      }
      if (item.copyOf == null) {
        peers.push([item])
        groups.set(file.size, peers)
        pending.set(book.format, (pending.get(book.format) ?? 0) + 1)
      }
      rows.push(item)
    } catch (error) {
      signal.throwIfAborted()
      rows.push({
        index,
        file,
        error: error instanceof Error ? error.message : 'Unable to read this file.',
      })
    }
  }

  // Retrieve each relevant saved file at most once, including on browsers
  // where IndexedDB has to materialize the entire file into an ArrayBuffer.
  const existing = books.filter((book) => {
    const size = sizes.get(book)
    return pending.has(book.format) && (size === undefined || groups.has(size))
  })
  let unchecked = 0
  for (const [index, book] of existing.entries()) {
    signal.throwIfAborted()
    if (!pending.get(book.format)) continue
    progress({ phase: 'library', current: index + 1, total: existing.length, name: book.title })
    try {
      const stored = await getBlob(book.id)
      signal.throwIfAborted()
      sizes.set(book, stored.size)
      for (const group of groups.get(stored.size) ?? []) {
        const first = group[0]
        if (first.existing || book.format !== first.book.format) continue
        if (await sameFile(first.file, stored, signal)) {
          for (const item of group) item.existing = book
          pending.set(book.format, pending.get(book.format)! - 1)
          break
        }
      }
    } catch {
      signal.throwIfAborted()
      // A missing library file is not evidence that the candidate is new.
      // In this case even a single-file import must show a review step.
      unchecked++
    }
  }
  return { rows, unchecked }
}

export function additions(items: ImportItem[], shelf = '') {
  const updated = Date.now()
  const books = items.map(({ book, file }) => {
    const next = { ...book, updated, ...(shelf ? { shelves: [shelf] } : {}) }
    sizes.set(next, file.size)
    return next
  })
  return { books, files: Object.fromEntries(items.map(({ file, book }) => [book.id, file])) }
}
