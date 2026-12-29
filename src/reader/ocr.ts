import type { Crop } from './crop'

type Size = Pick<Crop, 'width' | 'height'>
type Scan = { png: ArrayBuffer; dpi: number }
export type ScanPage = (page: number, area: Crop, signal: AbortSignal) => Promise<Scan>
export type OcrRequest = Scan & { base: string; full: boolean }
export type OcrReply = { progress: number } | { text: string } | { failed: true }

// The capture frame is measured in pixels of the current PDF canvas. Use
// ratios so it selects the same document region at every screen resolution.
export function relativeCrop(crop: Crop, size: Size): Crop {
  return {
    x: crop.x / size.width,
    y: crop.y / size.height,
    width: crop.width / size.width,
    height: crop.height / size.height,
  }
}

// Re-render at a useful resolution for small print even on a phone. Bound
// both dimensions and the total pixel count on oversized PDF pages.
export function scanLayout(page: Size, area: Crop) {
  const w = page.width * area.width
  const h = page.height * area.height
  const scale = Math.min(240 / 72, 3000 / Math.max(w, h), Math.sqrt(4_200_000 / (w * h)))
  if (!(scale > 0) || !(w > 0) || !(h > 0)) throw Error('Invalid page dimensions')
  return {
    x: page.width * area.x * scale,
    y: page.height * area.y * scale,
    width: Math.max(1, Math.floor(w * scale)),
    height: Math.max(1, Math.floor(h * scale)),
    scale,
    dpi: Math.max(70, Math.round(scale * 72)),
  }
}

// One disposable worker per explicit request. Closing the dialog or stopping
// the job tears down the WASM heap even while the recognizer is synchronous.
export async function recognize(
  scan: Scan,
  full: boolean,
  signal: AbortSignal,
  progress: (value: number) => void,
): Promise<string> {
  signal.throwIfAborted()
  const base = new URL(import.meta.env.BASE_URL + 'ocr/', document.baseURI).href
  const worker = new Worker(new URL('./ocr.worker.ts', import.meta.url), { name: 'Lumen OCR' })
  let cancel: () => void = () => {}
  try {
    return await new Promise<string>((resolve, reject) => {
      cancel = () => reject(signal.reason)
      signal.addEventListener('abort', cancel, { once: true })
      const fail = () => reject(Error('Recognition failed'))
      worker.onerror = (e) => {
        e.preventDefault()
        fail()
      }
      worker.onmessageerror = fail
      worker.onmessage = ({ data }: MessageEvent<OcrReply>) => {
        if ('progress' in data) progress(data.progress)
        else if ('text' in data) resolve(data.text)
        else fail()
      }
      worker.postMessage({ ...scan, base, full } satisfies OcrRequest, [scan.png])
    })
  } finally {
    signal.removeEventListener('abort', cancel)
    worker.terminate()
  }
}
