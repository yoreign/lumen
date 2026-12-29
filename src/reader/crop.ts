import { maxSide } from '../figures'

export type Media = HTMLCanvasElement | HTMLImageElement
export type Point = { x: number; y: number }
type Size = { width: number; height: number }
export type Crop = Point & Size
export type Handle = 'nw' | 'ne' | 'se' | 'sw' | 'move' | 'draw'
export type Graphic = {
  media: Media
  size: Size
  center: Point
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
const minimum = (length: number) => Math.min(length, 12)

// Store coordinates as integer source pixels. The crop is unchanged by CSS
// zoom, a change in device pixel ratio or a resize of the dialog.
export function point(clientX: number, clientY: number, rect: DOMRect, size: Size): Point {
  return {
    x: clamp(Math.round(((clientX - rect.left) * size.width) / rect.width), 0, size.width),
    y: clamp(Math.round(((clientY - rect.top) * size.height) / rect.height), 0, size.height),
  }
}

export function graphics(content: HTMLElement, pdf: boolean): Media[] {
  // Read only PDF.js's document canvas or locally decoded raster resources
  // created by the EPUB renderer. No serialized markup or browser screenshots.
  if (pdf) {
    const canvas = content.parentElement?.querySelector('canvas')
    return canvas ? [canvas] : []
  }
  return [...content.querySelectorAll<HTMLImageElement>('img[src^="blob:"]')]
}

export function available(media: Media[], viewport: HTMLElement) {
  const view = viewport.getBoundingClientRect()
  const middle = view.top + view.height / 2
  let distance = Infinity
  let index = 0
  const items: Graphic[] = []
  for (const element of media) {
    if (element instanceof HTMLImageElement && !element.complete) continue
    const { width, height } =
      element instanceof HTMLCanvasElement
        ? element
        : { width: element.naturalWidth, height: element.naturalHeight }
    if (!width || !height) continue
    const rect = element.getBoundingClientRect()
    const top = Math.max(view.top, rect.top)
    const bottom = Math.min(view.bottom, rect.bottom)
    const left = Math.max(view.left, rect.left)
    const right = Math.min(view.right, rect.right)
    const size = { width, height }
    const center =
      bottom > top && right > left
        ? point((left + right) / 2, (top + bottom) / 2, rect, size)
        : { x: width / 2, y: height / 2 }
    const current = Math.abs(middle - clamp(middle, rect.top, rect.bottom))
    if (current < distance) {
      index = items.length
      distance = current
    }
    items.push({ media: element, size, center })
  }
  return { items, index }
}

export const whole = (size: Size): Crop => ({ x: 0, y: 0, ...size })

export function initialCrop({ media, size, center }: Graphic): Crop {
  if (media instanceof HTMLImageElement) return whole(size)
  const width = Math.max(minimum(size.width), Math.round(size.width * 0.8))
  const height = Math.max(minimum(size.height), Math.round(size.height * 0.52))
  return {
    x: clamp(Math.round(center.x - width / 2), 0, size.width - width),
    y: clamp(Math.round(center.y - height / 2), 0, size.height - height),
    width,
    height,
  }
}

export function adjust(size: Size, original: Crop, mode: Handle, delta: Point, start?: Point): Crop {
  const { x, y, width, height } = original
  const minW = minimum(size.width)
  const minH = minimum(size.height)
  if (mode === 'draw' && start) {
    const w = clamp(Math.abs(delta.x), minW, size.width)
    const h = clamp(Math.abs(delta.y), minH, size.height)
    return {
      x: clamp(start.x - (delta.x < 0 ? w : 0), 0, size.width - w),
      y: clamp(start.y - (delta.y < 0 ? h : 0), 0, size.height - h),
      width: w,
      height: h,
    }
  }
  if (mode === 'move') {
    return {
      x: clamp(x + delta.x, 0, size.width - width),
      y: clamp(y + delta.y, 0, size.height - height),
      width,
      height,
    }
  }
  const left = mode.includes('w') ? clamp(x + delta.x, 0, x + width - minW) : x
  const top = mode.includes('n') ? clamp(y + delta.y, 0, y + height - minH) : y
  const right = mode.includes('e') ? clamp(x + width + delta.x, x + minW, size.width) : x + width
  const bottom = mode.includes('s') ? clamp(y + height + delta.y, y + minH, size.height) : y + height
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export function fit(size: Size, limit: number) {
  const scale = Math.min(1, limit / Math.max(size.width, size.height))
  return {
    width: Math.max(1, Math.round(scale * size.width)),
    height: Math.max(1, Math.round(scale * size.height)),
  }
}

const failed = 'Unable to copy this image. Try a smaller area or another page.'
export function draw(canvas: HTMLCanvasElement, media: Media, crop: Crop, limit: number) {
  const { width, height } = fit(crop, limit)
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw Error(failed)
  context.fillStyle = 'white'
  context.fillRect(0, 0, width, height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(media, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
}

export function exportCrop(media: Media, crop: Crop) {
  return new Promise<Blob>((resolve, reject) => {
    const canvas = document.createElement('canvas')
    draw(canvas, media, crop, maxSide)
    canvas.toBlob((blob) => {
      canvas.width = canvas.height = 0
      if (blob?.size) resolve(blob)
      else reject(Error(failed))
    }, 'image/png')
  })
}
