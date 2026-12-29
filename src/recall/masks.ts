import type { Mask } from './types'

export type Point = Pick<Mask, 'x' | 'y'>
export const maxMasks = 40

const clamp = (value: number, max = 1) => Math.max(0, Math.min(max, value))

export function pointOnImage(
  event: { clientX: number; clientY: number },
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
): Point {
  return {
    x: clamp((event.clientX - rect.left) / Math.max(1, rect.width)),
    y: clamp((event.clientY - rect.top) / Math.max(1, rect.height)),
  }
}

export function maskAt({ x, y }: Point): Mask {
  const w = 0.24
  const h = 0.14
  return { x: clamp(x - w / 2, 1 - w), y: clamp(y - h / 2, 1 - h), w, h }
}

/** Drag in any direction. Keep tiny drags visible without crossing the image edge. */
export function drawMask(start: Point, end: Point): Mask {
  const w = Math.max(0.01, Math.abs(end.x - start.x))
  const h = Math.max(0.01, Math.abs(end.y - start.y))
  return { x: Math.min(start.x, end.x, 1 - w), y: Math.min(start.y, end.y, 1 - h), w, h }
}

export function adjustMask(mask: Mask, delta: Point, resize: boolean): Mask {
  const { x, y, w, h } = mask
  if (resize)
    return {
      x,
      y,
      w: Math.min(1 - x, Math.max(0.01, w + delta.x)),
      h: Math.min(1 - y, Math.max(0.01, h + delta.y)),
    }
  return { x: clamp(x + delta.x, 1 - w), y: clamp(y + delta.y, 1 - h), w, h }
}

export function maskStyle({ x, y, w, h }: Mask) {
  return { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' }
}
