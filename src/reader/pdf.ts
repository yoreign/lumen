import {
  getDocument,
  GlobalWorkerOptions,
  PDFWorker,
  PasswordException,
  TextLayer,
  VerbosityLevel,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import 'react-pdf/dist/Page/TextLayer.css'
import type { ReadingDocument, Section } from './document'
import { scanLayout } from './ocr'
import { layerBreaks, pdfColumns } from './pdfColumns'
import { attachPdfLinks, internalDestination } from './pdfLinks'
import { trial } from '../edition'
import { EmbeddedPdfAssets } from '../trial/pdfAssets'

GlobalWorkerOptions.workerSrc = worker
// Give the single-file trial a module worker directly. On an opaque file
// origin, a second worker cannot import the first worker's blob address.
// Documents share the external worker, so closing one cannot destroy a
// concurrent book inspection or text search.
let embeddedWorker: PDFWorker | undefined

async function outline(pdf: PDFDocumentProxy): Promise<Section[]> {
  const items = ((await pdf.getOutline()) || []).slice(0, 2000)
  const sections: Section[] = []
  // Resolve internal destinations only. No navigation to URLs supplied by a PDF.
  for (let inspected = 0; items.length && inspected < 2000; inspected++) {
    const item = items.shift()!
    if (item.items?.length) {
      items.unshift(...item.items.slice(0, 2000 - inspected))
      items.length = Math.min(items.length, 2000 - inspected)
    }
    if (!item.dest) continue
    try {
      const dest = await internalDestination(pdf, item.dest)
      if (dest) sections.push({ ...dest, title: item.title })
    } catch {
      // A broken bookmark should not hide the remaining table of contents.
    }
  }
  return sections
}

function paint(page: PDFPageProxy, width: number, thumbnail = false) {
  const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
  const canvas = document.createElement('canvas')
  // Bound the pixel buffer independently of display zoom, including on HiDPI phones.
  const ratio = Math.min(
    thumbnail ? 1 : window.devicePixelRatio || 1,
    Math.sqrt(12_000_000 / (viewport.width * viewport.height)),
    8192 / Math.max(viewport.width, viewport.height),
  )
  canvas.width = Math.max(1, Math.round(viewport.width * ratio))
  canvas.height = Math.max(1, Math.round(viewport.height * ratio))
  canvas.style.width = viewport.width + 'px'
  canvas.style.height = viewport.height + 'px'
  canvas.setAttribute('aria-hidden', 'true')
  const task = page.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] })
  return { canvas, viewport, task }
}

export async function openPdf(data: ArrayBuffer): Promise<ReadingDocument> {
  const assets = new URL(import.meta.env.BASE_URL + 'pdfjs/', document.baseURI).href
  const loader = getDocument({
    data,
    cMapUrl: assets + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: assets + 'standard_fonts/',
    wasmUrl: assets + 'wasm/',
    iccUrl: assets + 'iccs/',
    ...(trial && {
      worker: (embeddedWorker ??= PDFWorker.create({ port: new Worker(worker, { type: 'module' }) })),
      disableWorkerRendering: true,
      useSystemFonts: false,
      useWorkerFetch: false,
      BinaryDataFactory: EmbeddedPdfAssets,
    }),
    maxImageSize: 50_000_000,
    enableXfa: false,
    verbosity: VerbosityLevel.ERRORS,
  })
  const destroy = () => {
    void loader.destroy().catch(() => {})
  }
  try {
    const pdf = await loader.promise
    if (!pdf.numPages) throw new Error()
    const info = await pdf.getMetadata().then(
      (meta) => meta.info as Record<string, unknown>,
      () => ({}) as Record<string, unknown>,
    )
    return {
      title: typeof info.Title === 'string' && !/^untitled$/i.test(info.Title) ? info.Title : '',
      author: typeof info.Author === 'string' && !/^anonymous$/i.test(info.Author) ? info.Author : '',
      pages: pdf.numPages,
      async thumbnail() {
        const page = await pdf.getPage(1)
        const { width, height } = page.getViewport({ scale: 1 })
        const { canvas, task } = paint(page, Math.min(240, (width * 360) / height), true)
        await task.promise
        return canvas.toDataURL('image/jpeg', 0.82)
      },
      outline: () => outline(pdf),
      async render(host, index, width, signal) {
        const page = await pdf.getPage(index)
        signal.throwIfAborted()
        const { canvas, viewport, task } = paint(page, width)
        const layer = document.createElement('div')
        layer.className = 'textLayer'
        host.style.width = viewport.width + 'px'
        host.style.setProperty('--total-scale-factor', String(viewport.scale * page.userUnit))
        host.style.setProperty('--scale-round-x', '1px')
        host.style.setProperty('--scale-round-y', '1px')
        host.append(canvas, layer)
        const columns = pdfColumns()
        const text = new TextLayer({
          textContentSource: page.streamTextContent().pipeThrough(
            new TransformStream<TextContent, TextContent>({
              transform(chunk, out) {
                columns.append(chunk.items)
                out.enqueue(chunk)
              },
            }),
          ),
          container: layer,
          viewport,
        })
        const cancel = () => {
          task.cancel()
          text.cancel()
        }
        signal.addEventListener('abort', cancel, { once: true })
        try {
          // Damaged or scanned text layers can still have a perfectly readable image.
          await Promise.all([task.promise, text.render().catch(() => {})])
          signal.throwIfAborted()
        } finally {
          signal.removeEventListener('abort', cancel)
        }
        signal.addEventListener('abort', () => page.cleanup(), { once: true })
        if (columns.breaks.length) layerBreaks.set(layer, columns.breaks)
        // Bad references must not delay reading, selection or diagram capture.
        void attachPdfLinks(pdf, page, layer, viewport, signal).catch(() => {})
        return layer
      },
      async text(index) {
        const page = await pdf.getPage(index)
        const content = await page.getTextContent()
        const columns = pdfColumns()
        columns.append(content.items)
        const text = content.items.map((i) => ('str' in i ? i.str : '')).join('')
        return columns.breaks.length ? { text, breaks: columns.breaks } : text
      },
      async scan(index, area, signal) {
        const page = await pdf.getPage(index)
        signal.throwIfAborted()
        const { x, y, width, height, scale, dpi } = scanLayout(page.getViewport({ scale: 1 }), area)
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        // Draw only the chosen region into a separate canvas. The original
        // text layer, highlights, filters and reading position stay untouched.
        const task = page.render({
          canvas,
          viewport: page.getViewport({ scale }),
          transform: [1, 0, 0, 1, -x, -y],
        })
        const cancel = () => task.cancel()
        signal.addEventListener('abort', cancel, { once: true })
        try {
          await task.promise
          signal.throwIfAborted()
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
          signal.throwIfAborted()
          if (!blob?.size) throw Error('Unable to prepare page')
          return { png: await blob.arrayBuffer(), dpi }
        } finally {
          signal.removeEventListener('abort', cancel)
          canvas.width = canvas.height = 0
        }
      },
      destroy,
    }
  } catch (error) {
    destroy()
    if (error instanceof PasswordException)
      throw new Error('This PDF is password-protected. Choose an unlocked copy.')
    throw new Error('Could not read this PDF. Try a different copy.')
  }
}
