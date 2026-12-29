import { describe, expect, it } from 'vitest'
import { adjustMask, drawMask, maskAt, maskStyle, pointOnImage } from '../src/recall/masks'
import type { Mask } from '../src/recall/types'

function valid(mask: Mask) {
  expect(mask.x).toBeGreaterThanOrEqual(0)
  expect(mask.y).toBeGreaterThanOrEqual(0)
  expect(mask.w).toBeGreaterThan(0)
  expect(mask.h).toBeGreaterThan(0)
  expect(mask.x + mask.w).toBeLessThanOrEqual(1 + 1e-6)
  expect(mask.y + mask.h).toBeLessThanOrEqual(1 + 1e-6)
}

describe('image occlusion coordinates', () => {
  it('uses the current displayed image including scrolling, zoom and pointer capture beyond its edges', () => {
    const event = { clientX: 300, clientY: 210 }
    expect(pointOnImage(event, { left: 100, top: 10, width: 800, height: 400 })).toEqual({
      x: 0.25,
      y: 0.5,
    })
    expect(pointOnImage(event, { left: -100, top: -190, width: 1600, height: 800 })).toEqual({
      x: 0.25,
      y: 0.5,
    })
    expect(pointOnImage(event, { left: 320, top: 10, width: 100, height: 200 })).toEqual({ x: 0, y: 1 })
  })

  it('draws the same box in all four directions and renders a percentage of the image', () => {
    for (const x of [0.25, 0.75])
      for (const y of [0.125, 0.875]) {
        const mask = drawMask({ x, y }, { x: 1 - x, y: 1 - y })
        expect(maskStyle(mask)).toEqual({ left: '25%', top: '12.5%', width: '50%', height: '75%' })
      }
  })

  it('keeps taps and very small drag gestures valid at every image edge', () => {
    for (const x of [0, 0.002, 0.5, 0.999, 1])
      for (const y of [0, 0.01, 0.5, 0.998, 1]) {
        valid(maskAt({ x, y }))
        valid(drawMask({ x, y }, { x, y }))
      }
  })

  it('clamps movement and resizing without changing the original box', () => {
    const source = { x: 0.5, y: 0.25, w: 0.25, h: 0.25 }
    const move = adjustMask(source, { x: 2, y: -1 }, false)
    expect(move).toEqual({ x: 0.75, y: 0, w: 0.25, h: 0.25 })
    const fill = adjustMask(move, { x: 10, y: 10 }, true)
    expect(fill).toEqual({ x: 0.75, y: 0, w: 0.25, h: 1 })
    valid(adjustMask(fill, { x: -10, y: -10 }, true))
    expect(source).toEqual({ x: 0.5, y: 0.25, w: 0.25, h: 0.25 })
  })
})
