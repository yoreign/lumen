import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import { imageHeader, imageInfo } from '../../src/figures'
import { imageBlob, raster, sectionImages } from '../../src/reader/raster'

// Change only encoded dimensions. No browser should decode these test headers.
const sample = readFileSync('public/icon-192.png')
function png(width: number, height: number) {
  const bytes = Buffer.from(sample)
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}

test('the shared header reader respects archive slices and static formats', async () => {
  const slice = Buffer.concat([Buffer.alloc(13), sample, Buffer.alloc(13)]).subarray(13, -13)
  const info = imageHeader(slice)
  expect(info).toEqual({ type: 'image/png', width: 192, height: 192 })
  expect(raster(slice)).toEqual(info)
  const blob = imageBlob(slice, info)
  expect(blob.size).toBe(sample.length)
  expect(await imageInfo(blob)).toEqual(info)
  expect(raster(readFileSync('public/cover-0.webp'))).toEqual({
    type: 'image/webp',
    width: 360,
    height: 540,
  })
  expect(raster(Buffer.from('ffd8ffc2000b080324040001011100', 'hex'))).toEqual({
    type: 'image/jpeg',
    width: 1024,
    height: 804,
  })
})

test('GIF frame bounds, animation flags and truncated headers are checked before decode', () => {
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
  expect(raster(gif)).toEqual({ type: 'image/gif', width: 1, height: 1 })
  const frame = gif.indexOf(0x2c)
  const animated = Buffer.concat([gif.subarray(0, -1), gif.subarray(frame)])
  const invalid = Buffer.from(gif)
  invalid.writeUInt16LE(2, frame + 5)
  const apng = Buffer.from(sample)
  apng.write('acTL', 37)
  const webp = Buffer.alloc(30)
  webp.write('RIFF....WEBPVP8X')
  webp[20] = 2
  for (const bytes of [animated, invalid, apng, webp, gif.subarray(0, 9), Buffer.from('<svg/>')])
    expect(raster(bytes)).toBe('Unsupported or animated image')
})

test('only static AVIF image properties supply dimensions', () => {
  function box(kind: string, body: Buffer) {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(body.length + 8)
    head.write(kind, 4)
    return Buffer.concat([head, body])
  }
  const ftyp = box('ftyp', Buffer.from('avif'))
  const ispe = box('ispe', Buffer.from('000000000000005000000064', 'hex'))
  const meta = box('meta', Buffer.concat([Buffer.alloc(4), box('iprp', box('ipco', ispe))]))
  expect(raster(Buffer.concat([ftyp, meta]))).toEqual({ type: 'image/avif', width: 80, height: 100 })
  expect(raster(Buffer.concat([ftyp, box('mdat', ispe)]))).toBe('Unsupported or animated image')
  expect(raster(Buffer.concat([ftyp, meta, box('moov', Buffer.alloc(0))]))).toBe(
    'Unsupported or animated image',
  )
})

test('a section caps decoded pixels, charges a shared image once and revokes each URL on exit', () => {
  const controller = new AbortController()
  const image = sectionImages(controller.signal)
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  try {
    expect(image(png(0, 1200))).toBe('Unsupported or animated image')
    expect(image(png(32_000, 2))).toBe('Image too large')
    expect(image(png(8001, 5000))).toBe('Image too large')
    const first = png(8000, 5000)
    const graphic = image(first)
    expect(graphic).toMatchObject({ width: 8000, height: 5000 })
    expect(image(first)).toBe(graphic)
    expect(image(png(5000, 5000))).toBe('Section image limit reached')
    expect(image(png(6000, 4000))).toMatchObject({ width: 6000, height: 4000 })
    expect(image(sample)).toBe('Section image limit reached')
    controller.abort()
    expect(revoke).toHaveBeenCalledTimes(2)
    expect(() => image(first)).toThrow()
  } finally {
    controller.abort()
    revoke.mockRestore()
  }
})
