import { describe, expect, it } from 'vitest'
import { recognize, relativeCrop, scanLayout } from '../src/reader/ocr'

const full = { x: 0, y: 0, width: 1, height: 1 }

describe('recognition input', () => {
  it('maps a selection back to document coordinates independently of display zoom and pixel density', () => {
    const doc = { width: 432, height: 576 }
    const crop = relativeCrop({ x: 54, y: 36, width: 108, height: 72 }, { width: 216, height: 288 })
    expect(crop).toEqual({ x: 0.25, y: 0.125, width: 0.5, height: 0.25 })
    expect(
      relativeCrop({ x: 450, y: 300, width: 900, height: 600 }, { width: 1800, height: 2400 }),
    ).toEqual(crop)
    expect(scanLayout(doc, crop)).toEqual({
      x: 360,
      y: 240,
      width: 720,
      height: 480,
      scale: 240 / 72,
      dpi: 240,
    })
  })

  it.each([
    [10_000, 8000],
    [2000, 30],
    [20, 10_000],
    [600, 800],
    [0.5, 0.1],
  ])('bounds both axes and total area when rasterizing %d by %d', (width, height) => {
    const result = scanLayout({ width, height }, full)
    expect(result.width * result.height).toBeLessThanOrEqual(4_200_000)
    expect(Math.max(result.width, result.height)).toBeLessThanOrEqual(3000)
    expect(Math.min(result.width, result.height)).toBeGreaterThanOrEqual(1)
    expect(result.dpi).toBeGreaterThanOrEqual(70)
    expect(result.dpi).toBeLessThanOrEqual(240)
  })

  it('retains detail on a small passage in a very large atlas', () => {
    const page = { width: 3000, height: 4000 }
    const block = { x: 0.3, y: 0.75, width: 0.16, height: 0.06 }
    expect(scanLayout(page, full).scale).toBeLessThan(1)
    expect(scanLayout(page, block)).toMatchObject({ width: 1600, height: 800, dpi: 240 })
  })

  it('fails before rendering invalid dimensions or opening a cancelled worker', async () => {
    expect(() => scanLayout({ width: 0, height: 300 }, full)).toThrow()
    expect(() => scanLayout({ width: 20, height: Infinity }, full)).toThrow()
    const signal = AbortSignal.abort()
    const result = recognize({ png: new ArrayBuffer(0), dpi: 240 }, true, signal, () => {})
    await expect(result).rejects.toBe(signal.reason)
  })
})
