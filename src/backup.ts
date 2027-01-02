import type { Library } from './types'
import { normalizeLibraryTopics } from './zettel/libraryTopics'
import type { Figure } from './recall/types'
import { imageInfo, maxImageBytes } from './figures'
import { checkReferences, imageList, latestVersion } from './archive/schema'
import {
  defaults,
  encodeMetadata,
  readFrames,
  readLegacy,
  uint32,
  type BackupEstimate,
  type Limits,
} from './archive/frames'

export type { BackupEstimate } from './archive/frames'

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
async function checkFigure(blob: Blob, figure: Figure) {
  const error = Error('Invalid flashcard image. Your library is unchanged.')
  if (blob.size > maxImageBytes) throw error
  const info = await imageInfo(blob)
  if (info.width !== figure.width || info.height !== figure.height || info.type === 'image/webp')
    throw error
  return blob.slice(0, blob.size, info.type)
}
async function checkBook(file: Blob, format: 'pdf' | 'epub', failure: Error) {
  const intro = await file.slice(0, 1024).text()
  if (format === 'pdf' ? !intro.includes('%PDF-') : !intro.startsWith('PK')) throw failure
  return file
}
const bookError = () =>
  Error('A book file is missing or unreadable. Save a recovery copy to keep your other files.')

const invalid = () =>
  Error('Invalid library metadata. Export a recovery copy before making further changes.')

// A narrower policy is useful on memory-constrained devices. No caller can
// increase the format limits, including by passing a file's own declarations.
export function backupCodec(policy: Partial<Limits> = {}) {
  const limits = { ...defaults }
  for (const key of Object.keys(limits) as (keyof Limits)[]) {
    const n = policy[key]
    if (n !== undefined && Number.isSafeInteger(n) && n > 0) limits[key] = Math.min(n, defaults[key])
  }
  limits.legacyBytes = Math.min(limits.legacyBytes, limits.metadataBytes)
  limits.rowBytes = Math.min(limits.rowBytes, limits.metadataBytes)
  limits.frameBytes = Math.min(limits.frameBytes, limits.rowBytes)

  // Every file size takes at most nine decimal digits. This conservative scan
  // does not read attachments or guarantee storage space for the actual files.
  async function estimateBackup(data: Library): Promise<BackupEstimate> {
    let files = data.books.length
    try {
      data = normalizeLibraryTopics(data)
      const images = imageList(data)
      files += images.length
      if (files > limits.rows) throw Error('Too many files for a single library backup.')
      const failure = invalid()
      checkReferences(data, latestVersion, files, images.length, failure)
      const sizes = new Array<number>(files).fill(256 * 1024 * 1024)
      return (await encodeMetadata(data, sizes, limits, failure, true)).estimate
    } catch (error) {
      return {
        files,
        version: null,
        bytes: 0,
        rows: 0,
        pressure: 1,
        limit: limits.metadataBytes,
        rowLimit: limits.rows,
        error: error instanceof Error ? error.message : invalid().message,
      }
    }
  }

  async function exportBackup(
    data: Library,
    getBlob: (id: string) => Promise<Blob>,
    progress?: Progress,
  ) {
    data = normalizeLibraryTopics(data)
    const images = imageList(data)
    const failure = invalid()
    const blobs: Blob[] = []
    for (const book of data.books)
      blobs.push(await checkBook(await getBlob(book.id), book.format, bookError()))
    for (const figure of images) blobs.push(await checkFigure(await getBlob(figure.id), figure))
    checkReferences(data, latestVersion, blobs.length, images.length, failure)
    const sizes = blobs.map((blob) => blob.size)
    const { estimate, parts } = await encodeMetadata(data, sizes, limits, failure)
    const body = new Blob(['LUMEN-' + estimate.version + '\n', ...parts, ...blobs])
    return new Blob([body, uint32(await checksum(body, progress))], { type: 'application/octet-stream' })
  }

  async function parseBackup(file: Blob, progress?: Progress) {
    const error = Error('Invalid or incomplete Lumen backup. Your library is unchanged.')
    const header = /^LUMEN-([1-9]\d*)\n/.exec(await file.slice(0, 16).text())
    if (!header) throw error
    const version = Number(header[1])
    const headerBytes = header[0].length
    if (version > latestVersion)
      throw Error('This backup needs a newer Lumen release. Your library is unchanged.')
    if (file.size < headerBytes + 8) throw error
    const blob = version >= 2 ? file.slice(0, -4) : file
    const payload = headerBytes + 4
    const n = new DataView(await blob.slice(headerBytes, payload).arrayBuffer()).getUint32(0)
    if (version >= 6 ? n > limits.frames : n > limits.legacyBytes || payload + n > blob.size) throw error
    if (version >= 2) {
      const trailer = new DataView(await file.slice(-4).arrayBuffer()).getUint32(0)
      if ((await checksum(blob, progress)) !== trailer) throw error
    }
    let decoded
    try {
      decoded =
        version >= 6
          ? await readFrames(blob, n, limits, error, headerBytes)
          : readLegacy(
              JSON.parse(await blob.slice(payload, payload + n).text()),
              version,
              payload + n,
              error,
            )
    } catch {
      throw error
    }
    const { data, sizes } = decoded
    let start = decoded.start
    const images = imageList(data)
    checkReferences(data, version, sizes.length, images.length, error)
    if (sizes.reduce((sum, size) => sum + size, start) !== blob.size) throw error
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
    // Verify the original bytes and every record before adapting old topics.
    return { data: normalizeLibraryTopics(data), files, version }
  }

  // Preserve every readable file in a recovery copy, even if another tab
  // removed the rest. Keep questions, log entries and citation text intact.
  async function recoveryBackup(data: Library, getBlob: (id: string) => Promise<Blob>) {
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

  return { estimateBackup, exportBackup, parseBackup, recoveryBackup }
}

export const { estimateBackup, exportBackup, parseBackup, recoveryBackup } = backupCodec()
