import { fixtureArchive } from './backup-fixture'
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
  return { data, files, get: async (id: string) => files[id] }
}
it('recognizes encoded raster dimensions and refuses text including mislabeled SVG', async () => {
  expect(await imageInfo(image)).toEqual({ type: 'image/png', width: 192, height: 192 })
  const webp = new Uint8Array(readFileSync('public/cover-0.webp'))
  expect(await imageInfo(new Blob([webp]))).toEqual({ type: 'image/webp', width: 360, height: 540 })
  await expect(imageInfo(new Blob(['<svg></svg>'], { type: 'image/png' }))).rejects.toThrow()
  expect(() => decodeFigure('data:text/html;base64,AAAA')).toThrow()
})
it('uses the former format until the library contains image cards, then round trips bytes and masks', async () => {
  const { data, files, get } = withImage()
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
  await expect(exportBackup(data, get)).rejects.toThrow(/Invalid/)
  await expect(parseBackup(await fixtureArchive(data, files))).rejects.toThrow(/unchanged/)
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

it.each(['ba1f7729-eb8b-4db4-a50d-b8b6da14cd56', '0123456789abcdef0123456789abcdef'])(
  'recovers image drafts with a legacy UUID during export and import, preserving shared image bytes for %s',
  async (id) => {
    const { data, files, get } = withImage()
    const old = { ...figure, id }
    data.cards[2].figure = old
    data.cards[3].figure = old
    files[id] = image
    for (const backup of [await fixtureArchive(data, files), await exportBackup(data, get)]) {
      const result = await parseBackup(backup)
      expect(result.data.cards[2].figure?.id).toBe('fig-' + id)
      expect(result.data.cards[3].figure?.id).toBe('fig-' + id)
      expect(Buffer.from(await result.files['fig-' + id].arrayBuffer())).toEqual(png)
      expect(result.files[id]).toBeUndefined()
    }
    expect(data.cards[2].figure?.id).toEqual(id)
  },
)

it('refuses ambiguous or non-image file keys and bad book signatures before a download', async () => {
  const { data, files, get } = withImage()
  data.cards[2].figure = { ...figure, id: 'no-prefix' }
  files['no-prefix'] = image
  await expect(exportBackup(data, get)).rejects.toThrow(/Invalid/)
  await expect(parseBackup(await fixtureArchive(data, files))).rejects.toThrow(/Invalid/)
  data.cards[2].figure = figure
  files['guide-2'] = new Blob(['A mislabeled file.'])
  await expect(exportBackup(data, get)).rejects.toThrow(/book file/)
  await expect(parseBackup(await fixtureArchive(data, files))).rejects.toThrow(/Invalid/)
  const recovered = await parseBackup(await recoveryBackup(data, get))
  expect(recovered.data.books.map((b) => b.id)).toEqual(['guide-0', 'guide-1'])
  expect(recovered.data.notes).toEqual(data.notes)
})
