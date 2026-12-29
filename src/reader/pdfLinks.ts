import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'

type Viewport = ReturnType<PDFPageProxy['getViewport']>
export type PdfPoint = { left?: number; top?: number }
export type PdfDestination = { page: number; point?: PdfPoint }
type Link = { button: HTMLButtonElement; dest: PdfDestination }
const pages = new WeakMap<HTMLElement, { viewport: Viewport; links: Link[] }>()

// Resolve a name in this document or an explicit PDF destination. Only the
// page and a point survive. In particular, never apply a file's requested zoom.
export async function internalDestination(
  pdf: Pick<PDFDocumentProxy, 'getDestination' | 'getPageIndex' | 'numPages'>,
  raw: unknown,
): Promise<PdfDestination | undefined> {
  if (typeof raw === 'string') {
    if (!raw || raw.length > 512) return
    raw = await pdf.getDestination(raw)
  }
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 6) return
  const [ref, fit, ...args] = raw
  if (!args.every((v) => v === null || Number.isFinite(v))) return
  let point: PdfPoint | undefined
  switch (fit?.name) {
    case 'XYZ':
      if (args.length !== 3) return
      point = { left: args[0] ?? undefined, top: args[1] ?? undefined }
      break
    case 'FitR':
      if (args.length !== 4 || args.some((v) => v === null)) return
      point = { left: args[0], top: args[3] }
      break
    case 'FitH':
    case 'FitBH':
    case 'FitV':
    case 'FitBV':
      if (args.length !== 1) return
      if (args[0] !== null) point = fit.name.endsWith('H') ? { top: args[0] } : { left: args[0] }
      break
    case 'Fit':
    case 'FitB':
      if (args.length) return
      break
    default:
      return
  }
  let index: number
  if (typeof ref === 'number') index = ref
  else {
    if (!Number.isSafeInteger(ref?.num) || ref.num <= 0 || !Number.isSafeInteger(ref.gen) || ref.gen < 0)
      return
    index = await pdf.getPageIndex(ref)
  }
  if (Number.isInteger(index) && index >= 0 && index < pdf.numPages) return { page: index + 1, point }
}

function bounds(rect: unknown, viewport: Viewport) {
  if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite)) return
  const [a, b] = viewport.convertToViewportPoint(rect[0], rect[1])
  const [c, d] = viewport.convertToViewportPoint(rect[2], rect[3])
  if (![a, b, c, d].every(Number.isFinite)) return
  const left = Math.max(0, Math.min(a, c))
  const top = Math.max(0, Math.min(b, d))
  const width = Math.min(viewport.width, Math.max(a, c)) - left
  const height = Math.min(viewport.height, Math.max(b, d)) - top
  if (width < 1 || height < 1 || width * height > (viewport.width * viewport.height) / 2) return
  return { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' }
}

// The text layer is the identity of one page render. Each keyboard control is
// a sibling, so neither selection nor indexed text includes link labels.
export async function attachPdfLinks(
  pdf: PDFDocumentProxy,
  page: PDFPageProxy,
  layer: HTMLElement,
  viewport: Viewport,
  signal: AbortSignal,
) {
  const links: Link[] = []
  pages.set(layer, { viewport, links })
  const items = await page.getAnnotations({ intent: 'display' })
  let attempts = 0
  for (const item of items.slice(0, 256)) {
    if (signal.aborted || attempts >= 64) return
    // Invisible, Hidden, NoView and optional-content actions stay inert.
    if (
      item?.subtype !== 'Link' ||
      !item.dest ||
      item.annotationFlags & (1 | 2 | 32) ||
      item.oc ||
      item.url ||
      item.unsafeUrl ||
      item.action ||
      item.attachment ||
      item.resetForm ||
      item.setOCGState
    )
      continue
    const rect = bounds(item.rect, viewport)
    if (!rect) continue
    attempts++
    const dest = await internalDestination(pdf, item.dest).catch(() => undefined)
    if (!dest || signal.aborted) continue
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'reader-pdf-link'
    button.title = 'Go to page ' + dest.page + ' in this PDF'
    button.setAttribute('aria-label', button.title)
    Object.assign(button.style, rect)
    links.push({ button, dest })
    layer.parentElement?.append(button)
  }
}

export function pdfLinkAt(layer: HTMLElement, target: EventTarget, x: number, y: number) {
  const links = pages.get(layer)?.links
  if (!links) return
  // An explicit keyboard activation wins even when the rectangle contains a note.
  const keyed = links.find((link) => link.button === target)
  if (keyed) return keyed.dest
  return links.find(({ button }) => {
    const rect = button.getBoundingClientRect()
    return x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom
  })?.dest
}

export function pdfPosition(layer: HTMLElement, point: PdfPoint) {
  const viewport = pages.get(layer)?.viewport
  const host = layer.parentElement
  if (!viewport || !host) return
  const [x, y] = viewport.convertToViewportPoint(
    point.left ?? viewport.viewBox[0],
    point.top ?? viewport.viewBox[3],
  )
  if (!Number.isFinite(x) || !Number.isFinite(y)) return
  const box = host.getBoundingClientRect()
  return {
    left: box.left + Math.max(0, Math.min(x, viewport.width)),
    top: box.top + Math.max(0, Math.min(y, viewport.height)),
  }
}
