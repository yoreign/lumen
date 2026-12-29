import { expect, test } from 'vitest'
import { adjust, fit, point, whole } from '../../src/reader/crop'

const page = { width: 960, height: 1440 }
const region = { x: 100, y: 240, width: 400, height: 600 }

test('crop coordinates follow canvas pixels rather than CSS pixels', () => {
  const box = { left: 30, top: 70, width: 320, height: 480 } as DOMRect
  expect(point(110, 310, box, page)).toEqual({ x: 240, y: 720 })
  expect(point(-500, 1400, box, page)).toEqual({ x: 0, y: 1440 })
  expect(fit({ width: 4800, height: 2400 }, 2048)).toEqual({ width: 2048, height: 1024 })
  expect(fit(region, 2048)).toEqual({ width: 400, height: 600 })
})

test('the crop remains inside the image when drawing backwards, moving or resizing each corner', () => {
  expect(adjust(page, region, 'draw', { x: -270, y: -360 }, { x: 300, y: 400 })).toEqual({
    x: 30,
    y: 40,
    width: 270,
    height: 360,
  })
  expect(adjust(page, region, 'move', { x: 4000, y: -2000 })).toEqual({ ...region, x: 560, y: 0 })
  expect(adjust(page, region, 'nw', { x: 20, y: 30 })).toEqual({
    x: 120,
    y: 270,
    width: 380,
    height: 570,
  })
  expect(adjust(page, region, 'ne', { x: 20, y: 30 })).toEqual({
    x: 100,
    y: 270,
    width: 420,
    height: 570,
  })
  expect(adjust(page, region, 'se', { x: 20, y: 30 })).toEqual({ ...region, width: 420, height: 630 })
  expect(adjust(page, region, 'sw', { x: 20, y: 30 })).toEqual({
    x: 120,
    y: 240,
    width: 380,
    height: 630,
  })
  for (const size of [page, { width: 4, height: 8 }]) {
    for (const mode of ['draw', 'move', 'nw', 'ne', 'se', 'sw'] as const) {
      for (const x of [-2000, 0, 2000])
        for (const y of [-2000, 0, 2000]) {
          const result = adjust(size, whole(size), mode, { x, y }, { x: 1, y: 2 })
          expect(result.x).toBeGreaterThanOrEqual(0)
          expect(result.y).toBeGreaterThanOrEqual(0)
          expect(result.x + result.width).toBeLessThanOrEqual(size.width)
          expect(result.y + result.height).toBeLessThanOrEqual(size.height)
          expect(Math.min(result.width, result.height)).toBeGreaterThan(0)
        }
    }
  }
})
