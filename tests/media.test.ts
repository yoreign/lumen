import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { seed } from '../src/seed'
import { openLibrary } from '../src/store'
import { exportBackup, parseBackup, recoveryBackup } from '../src/backup'
import { imageInfo, decodeFigure } from '../src/figures'

const png = readFileSync('public/icon-192.png')
const image = decodeFigure('data:image/png;base64,' + png.toString('base64'))
const figure = { id: 'fig-x', width: 192, height: 192, masks: [{ x: 0.1, y: 0.4, w: 0.3, h: 0.6 }] }
function withImage() {
  const { data, files } = seed()
  data.cards[2].figure = figure
  files[figure.id] = image
  return { data, get: async (id: string) => files[id] }
}
it('recognizes encoded raster dimensions and refuses text including mislabeled SVG', async () => {
  expect(await imageInfo(image)).toEqual({ type: 'image/png', width: 192, height: 192 })
  const webp = new Uint8Array(readFileSync('public/cover-0.webp'))
  expect(await imageInfo(new Blob([webp]))).toEqual({ type: 'image/webp', width: 360, height: 540 })
  await expect(imageInfo(new Blob(['<svg></svg>'], { type: 'image/png' }))).rejects.toThrow()
  expect(() => decodeFigure('data:text/html;base64,AAAA')).toThrow()
})
it('uses the former format until the library contains image cards, then round trips bytes and masks', async () => {
  const { data, get } = withImage()
  const legacy = seed().data
  const plain = await exportBackup(
    {
      ...legacy,
      boards: undefined,
      notes: legacy.notes.map((n) => ({ ...n, descriptions: undefined })),
    },
    get,
  )
  expect(await plain.slice(0, 8).text()).toBe('LUMEN-2\n')
  const bundle = await exportBackup(data, get)
  expect(await bundle.slice(0, 8).text()).toBe('LUMEN-3\n')
  const result = await parseBackup(bundle)
  expect(result.data).toEqual(data)
  expect(result.files[figure.id].type).toBe('image/png')
  expect(Buffer.from(await result.files[figure.id].arrayBuffer())).toEqual(png)
  const bytes = new Uint8Array(await bundle.arrayBuffer())
  bytes[bytes.length - 20] ^= 1
  await expect(parseBackup(new Blob([bytes]))).rejects.toThrow(/unchanged/)
  data.cards[2].figure = { ...figure, masks: [{ x: 0.5, w: 0.6, y: 0.2, h: 0.1 }] }
  await expect(parseBackup(await exportBackup(data, get))).rejects.toThrow(/unchanged/)
  data.cards[2].figure = { ...figure, height: 1000 }
  await expect(exportBackup(data, get)).rejects.toThrow(/image/)
})
it('recovers the readable files and still preserves questions when an image is gone', async () => {
  const { data, get } = withImage()
  const restored = await parseBackup(
    await recoveryBackup(data, async (id) => {
      if (id === figure.id || id === 'guide-1') throw Error('Missing')
      return get(id)
    }),
  )
  expect(Object.keys(restored.files)).toEqual(['guide-0', 'guide-2'])
  expect(restored.data.cards[2]).toEqual({ ...data.cards[2], figure: undefined })
})
it('saves a card image separately, keeps it while any card references it, and deletes the orphan once', async () => {
  const a = await openLibrary()
  const cards = a.snapshot().data.cards.map((c, i) => (i < 2 ? { ...c, figure } : c))
  a.write((d) => ({ ...d, cards }), { [figure.id]: image })
  await expect.poll(() => a.snapshot().status).toBe('saved')
  const b = await openLibrary()
  expect(b.snapshot().data.cards[1].figure).toEqual(figure)
  b.write((d) => ({ ...d, cards: cards.slice(1) }))
  await expect.poll(() => b.snapshot().status).toBe('saved')
  expect((await b.getBlob(figure.id)).size).toBe(png.length)
  b.write((d) => ({ ...d, cards: cards.slice(2) }))
  await expect.poll(() => b.snapshot().status).toBe('saved')
  await expect(b.getBlob(figure.id)).rejects.toThrow(/Diagram file unavailable/)
  expect((await b.getBlob('guide-1')).size).toBeGreaterThan(100)
  a.close()
  b.close()
})
