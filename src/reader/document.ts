import type { ScanPage } from './ocr'
import type { PageText } from './pageText'
import type { PdfPoint } from './pdfLinks'

export interface DocumentInfo {
  title: string
  author: string
  pages: number
  thumbnail: () => Promise<string | undefined>
}

export interface Section {
  page: number
  title: string
  anchor?: string
  point?: PdfPoint
}

export interface ReadingDocument extends DocumentInfo {
  outline: () => Promise<Section[]>
  /** Returns the subtree of selectable text. The host is owned by one render. */
  render: (host: HTMLElement, page: number, width: number, signal: AbortSignal) => Promise<HTMLElement>
  text: (page: number) => Promise<PageText>
  scan?: ScanPage
  destroy: () => void
}

export async function loadDocument(blob: Blob, format: 'pdf' | 'epub'): Promise<ReadingDocument> {
  const bytes = await blob.arrayBuffer()
  const doc =
    format === 'pdf'
      ? await (await import('./pdf')).openPdf(bytes)
      : await (await import('./epub')).openEpub(bytes)
  // Reusing extracted text avoids decoding every PDF page on each search. Only
  // keep a bounded cache in this reader, never a second copy in the library.
  const cache = new Map<number, PageText>()
  let cached = 0
  return {
    ...doc,
    async text(page) {
      const existing = cache.get(page)
      if (existing !== undefined) return existing
      const value = await doc.text(page)
      // Charge each numeric break as four UTF-16 units in this budget.
      const size =
        typeof value === 'string' ? value.length : value.text.length + 4 * (value.breaks?.length ?? 0)
      if (cached + size <= 5_000_000 && !cache.has(page)) {
        cached += size
        cache.set(page, value)
      }
      return value
    },
  }
}

export function thumbnailOf(image: ImageBitmap) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(240 / image.width, 360 / image.height, 1)
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const context = canvas.getContext('2d')
  if (!context || !canvas.width || !canvas.height) return
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.82)
}
