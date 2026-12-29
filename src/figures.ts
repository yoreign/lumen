import type { Figure } from './recall/types'
import { uid } from './utils'

export const maxImageBytes = 4 * 1024 * 1024
export const maxSide = 2048
const inputLimit = 32 * 1024 * 1024
const headerLimit = 1024 * 1024
const unsupported = 'Choose a readable PNG, JPEG or WebP image.'
const failed = 'This image could not be prepared. Try a smaller crop.'

// Check encoded dimensions before decoding a potentially very large raster.
// Do not trust a file suffix or a caller-supplied MIME type.
export async function imageInfo(blob: Blob) {
  return imageHeader(new Uint8Array(await blob.slice(0, headerLimit).arrayBuffer()))
}

export function imageHeader(data: Uint8Array) {
  const bytes = data.subarray(0, headerLimit)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ascii = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (
    bytes.length >= 24 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    ascii(12) === 'IHDR'
  ) {
    return { type: 'image/png', width: view.getUint32(16), height: view.getUint32(20) }
  }
  if (bytes.length >= 30 && ascii(0) === 'RIFF' && ascii(8) === 'WEBP') {
    if (ascii(12) === 'VP8X') {
      const u24 = (i: number) => view.getUint16(i, true) + (bytes[i + 2] << 16)
      return { type: 'image/webp', width: 1 + u24(24), height: 1 + u24(27) }
    }
    if (ascii(12) === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a) {
      return {
        type: 'image/webp',
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      }
    }
    if (ascii(12) === 'VP8L' && bytes[20] === 0x2f) {
      const bits = view.getUint32(21, true)
      return { type: 'image/webp', width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) }
    }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2
    while (i + 9 <= bytes.length && bytes[i] === 0xff) {
      const marker = bytes[i + 1]
      if (marker === 0xff) {
        i++
        continue
      }
      const size = view.getUint16(i + 2)
      if (size < 2 || marker === 0xda || marker === 0xd9) break
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        return { type: 'image/jpeg', width: view.getUint16(i + 7), height: view.getUint16(i + 5) }
      }
      i += 2 + size
    }
  }
  throw Error(unsupported)
}

function encoded(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((result) => (result ? resolve(result) : reject(Error(failed))), type, quality),
  )
}

export async function prepareFigure(blob: Blob): Promise<{ figure: Figure; imageData: string }> {
  if (!blob.size || blob.size > inputLimit) throw Error('Choose an image up to 32 MiB.')
  const info = await imageInfo(blob)
  if (!info.width || !info.height || info.width * info.height > 40_000_000)
    throw Error('Choose a smaller crop, up to 40 megapixels.')
  const url = URL.createObjectURL(blob.slice(0, blob.size, info.type))
  try {
    const image = new Image()
    image.src = url
    await image.decode().catch(() => {
      throw Error(unsupported)
    })
    // Draw once, baking in orientation, flattening animation and omitting file
    // metadata. A white background keeps transparent line drawings legible.
    const factor = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    const width = (canvas.width = Math.max(1, Math.round(image.naturalWidth * factor)))
    const height = (canvas.height = Math.max(1, Math.round(image.naturalHeight * factor)))
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw Error(failed)
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, width, height)
    let out = await encoded(canvas, 'image/png')
    if (out.size > 800_000) out = await encoded(canvas, 'image/jpeg', 0.91)
    if (out.size > maxImageBytes) out = await encoded(canvas, 'image/jpeg', 0.77)
    if (out.size > maxImageBytes) throw Error(failed)
    const imageData = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(Error(failed))
      reader.readAsDataURL(out)
    })
    return { figure: { id: 'fig-' + uid(), width, height, masks: [] }, imageData }
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Temporary drafts carry data URLs. Persist the binary only when Save is used.
export function decodeFigure(url: string) {
  const match = /^data:(image\/(?:png|jpeg));base64,/.exec(url)
  if (!match || url.length > 4 * Math.ceil(maxImageBytes / 3) + 32) throw Error(failed)
  const raw = atob(url.slice(match[0].length))
  if (!raw.length || raw.length > maxImageBytes) throw Error(failed)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i)
  return new Blob([bytes], { type: match[1] })
}
