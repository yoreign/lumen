import { imageHeader } from '../figures'

type Dimensions = ReturnType<typeof imageHeader>
type Illustration = (Dimensions & { url: string }) | string
const maxPixels = 40_000_000
const maxEdge = 16_384
const sectionPixels = 64_000_000

// Walk actual container blocks. Byte patterns inside compressed image data
// cannot tell us whether an image is animated, or which dimensions to trust.
function stillPng(view: DataView) {
  let pos = 8
  for (let i = 0; i < 1024 && pos + 12 <= view.byteLength; i++) {
    const kind = view.getUint32(pos + 4)
    if (kind === 0x6163544c) return false // acTL before IDAT identifies APNG.
    if (kind === 0x49444154) return true
    pos += 12 + view.getUint32(pos)
  }
  return false
}

function stillGif(view: DataView): Dimensions | undefined {
  const width = view.getUint16(6, true)
  const height = view.getUint16(8, true)
  const palette = (flags: number) => (flags & 128 ? 3 * (2 << (flags & 7)) : 0)
  let pos = 13 + palette(view.getUint8(10))
  let frame = false
  let budget = 150_000
  while (pos < view.byteLength && budget-- > 0) {
    const kind = view.getUint8(pos++)
    if (kind === 0x3b) return frame ? { type: 'image/gif', width, height } : undefined
    if (kind === 0x21)
      pos++ // extension label
    else if (kind === 0x2c && !frame) {
      if (
        view.getUint16(pos, true) + view.getUint16(pos + 4, true) > width ||
        view.getUint16(pos + 2, true) + view.getUint16(pos + 6, true) > height
      )
        return
      frame = true
      pos += 10 + palette(view.getUint8(pos + 8)) // descriptor, palette and LZW code size
    } else return
    while (budget-- > 0) {
      const size = view.getUint8(pos++)
      if (!size) break
      pos += size
    }
  }
}

function stillAvif(view: DataView): Dimensions | undefined {
  const path = ['meta', 'iprp', 'ipco']
  let budget = 1024
  let width = 0
  let height = 0
  function boxes(pos: number, end: number, depth: number): boolean {
    while (pos < end) {
      if (--budget < 0 || pos + 8 > end) return false
      const size = view.getUint32(pos) || end - pos
      if (size < 8 || pos + size > end) return false
      const kind = String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + pos + 4, 4))
      if (kind === 'moov') return false // image sequence
      if (kind === path[depth]) {
        if (!boxes(pos + (depth === 0 ? 12 : 8), pos + size, depth + 1)) return false
      } else if (depth === path.length && kind === 'ispe') {
        if (size < 20) return false
        // Take the upper bound when the container also lists auxiliary images.
        width = Math.max(width, view.getUint32(pos + 12))
        height = Math.max(height, view.getUint32(pos + 16))
      }
      pos += size
    }
    return true
  }
  if (boxes(0, view.byteLength, 0) && width && height) return { type: 'image/avif', width, height }
}

function dimensions(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const signature = String.fromCharCode(...data.subarray(0, 12))
  try {
    if (/^GIF8[79]a/.test(signature)) return stillGif(view)
    if (signature.slice(4) === 'ftypavif') return stillAvif(view)
    const info = imageHeader(data)
    if (info.type === 'image/png' && !stillPng(view)) return
    if (info.type === 'image/webp' && view.getUint32(12) === 0x56503858 && data[20] & 2) return
    return info
  } catch {
    // Unsupported or truncated image. Keep the rest of the section readable.
  }
}

export function raster(data: Uint8Array): Dimensions | string {
  const info = dimensions(data)
  if (!info?.width || !info.height) return 'Unsupported or animated image'
  if (Math.max(info.width, info.height) > maxEdge || info.width * info.height > maxPixels)
    return 'Image too large'
  return info
}

export function imageBlob(data: Uint8Array, info: Dimensions) {
  return new Blob([new Uint8Array(data)], { type: info.type })
}

/** One URL and one pixel charge per distinct file, scoped to a single render. */
export function sectionImages(signal: AbortSignal) {
  const images = new Map<Uint8Array, Illustration>()
  let remaining = sectionPixels
  signal.addEventListener(
    'abort',
    () => {
      for (const item of images.values()) if (typeof item !== 'string') URL.revokeObjectURL(item.url)
      images.clear()
    },
    { once: true },
  )
  return (data: Uint8Array): Illustration => {
    signal.throwIfAborted()
    const cached = images.get(data)
    if (cached) return cached
    const info = raster(data)
    let item: Illustration
    if (typeof info === 'string') item = info
    else if (info.width * info.height > remaining) item = 'Section image limit reached'
    else {
      remaining -= info.width * info.height
      item = { ...info, url: URL.createObjectURL(imageBlob(data, info)) }
    }
    images.set(data, item)
    return item
  }
}
