import { fixtureArchive } from './backup-fixture'
import 'fake-indexeddb/auto'
import { it, expect, vi } from 'vitest'
import { openLibrary } from '../src/store'
import { exportBackup, parseBackup } from '../src/backup'
import { seed } from '../src/seed'
import { gradeCard } from '../src/recall/scheduler'

it('retains books and rejects stale writes from a second tab', async () => {
  const x = await openLibrary(),
    y = await openLibrary()
  x.write((d) => ({ ...d, notes: [] }))
  y.write((d) => ({ ...d, cards: [] }))
  await expect.poll(() => x.snapshot().status).toBe('saved')
  await expect.poll(() => y.snapshot().status).toBe('conflict')
  const z = await openLibrary()
  expect(z.snapshot().data.notes).toHaveLength(0)
  expect(z.snapshot().data.cards).toHaveLength(12)
  expect((await z.getBlob('guide-0')).size).toBeGreaterThan(100)
  ;[x, y, z].forEach((s) => s.close())
})
it('round trips study history, rejects truncation, malformed headers and unsafe images', async () => {
  const { data, files } = seed()
  const { card, log } = gradeCard(data.cards[0], 3)
  data.cards[0] = card
  data.logs.push(log)
  const blob = await exportBackup(data, async (id) => files[id])
  const backup = await parseBackup(blob)
  expect(backup.data).toEqual(data)
  expect(await backup.files['guide-1'].arrayBuffer()).toEqual(await files['guide-1'].arrayBuffer())
  for (const bad of [blob.slice(0, blob.size - 1), new Blob(['LUMEN-1\nABCD']), new Blob(['{}'])])
    await expect(parseBackup(bad)).rejects.toThrow()
  data.books[0].cover = 'https://example.org/image'
  await expect(exportBackup(data, async (id) => files[id])).rejects.toThrow(/Invalid/)
  await expect(parseBackup(await fixtureArchive(data, files))).rejects.toThrow()
})

it('preserves block boundaries and the most recent draft during rapid changes', async () => {
  const a = await openLibrary()
  const { data } = seed()
  const cards = Array.from({ length: 398 }, (_, i) => ({
    ...data.cards[0],
    id: 'stress-' + i,
    front: 'question ' + i,
  }))
  a.write((d) => ({ ...d, cards, notes: data.notes, positions: { 'idea-2': { x: 12, y: 43 } } }))
  for (let i = 0; i < 40; i++) {
    a.write((d) => ({ ...d, flow: { started: 123, noteId: 'idea-2', step: 1, draft: 'answer ' + i } }))
  }
  await expect.poll(() => a.snapshot().status).toBe('saved')
  const b = await openLibrary()
  expect(b.snapshot().data.cards).toEqual(cards)
  expect(b.snapshot().data.flow?.draft).toBe('answer 39')
  b.write((d) => ({ ...d, cards: d.cards.slice(0, 256), flow: undefined }))
  await expect.poll(() => b.snapshot().status).toBe('saved')
  const c = await openLibrary()
  expect(c.snapshot().data.cards).toEqual(cards.slice(0, 256))
  expect(c.snapshot().data.flow).toBeUndefined()
  expect(c.snapshot().data.positions).toEqual({ 'idea-2': { x: 12, y: 43 } })
  ;[a, b, c].forEach((s) => s.close())
})

it('rolls back a whole replacement on a synchronous file storage failure and allows a retry', async () => {
  const a = await openLibrary()
  const previous = a.snapshot().data
  const { data, files } = seed()
  const next = { ...data, books: [{ ...data.books[0], id: 'replacement' }] }
  const originalPut = IDBObjectStore.prototype.put
  const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'books' && key === 'replacement')
      throw new DOMException('Simulated clone failure', 'DataCloneError')
    return originalPut.call(this, value, key)
  })
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    a.write(() => next, { replacement: files['guide-0'] })
    await expect.poll(() => a.snapshot().status).toBe('failed')
  } finally {
    spy.mockRestore()
    consoleError.mockRestore()
  }
  const b = await openLibrary()
  expect(b.snapshot().data).toEqual(previous)
  expect((await b.getBlob('guide-0')).size).toBeGreaterThan(100)
  await expect(b.getBlob('replacement')).rejects.toThrow()
  b.close()
  a.retry()
  await expect.poll(() => a.snapshot().status).toBe('saved')
  const c = await openLibrary()
  expect(c.snapshot().data).toEqual(next)
  expect((await c.getBlob('replacement')).size).toBe(files['guide-0'].size)
  await expect(c.getBlob('guide-0')).rejects.toThrow()
  a.close()
  c.close()
})

it('rejects same-size damage in the manifest, book body and trailer and reads original backups', async () => {
  const { data, files } = seed()
  const books = data.books.map((b) => files[b.id])
  const fixture = new TextEncoder().encode(
    JSON.stringify({ version: 1, sizes: books.map((b) => b.size), data }),
  )
  const size = new DataView(new ArrayBuffer(4))
  size.setUint32(0, fixture.length)
  const old = new Blob(['LUMEN-1\n', size, fixture, ...books])
  expect((await parseBackup(old)).data).toEqual(data)
  const file = await exportBackup(data, async (id) => files[id])
  const bytes = new Uint8Array(await file.arrayBuffer())
  for (const i of [230, bytes.length - 175, bytes.length - 1]) {
    const copy = bytes.slice()
    copy[i] ^= 1
    await expect(parseBackup(new Blob([copy]))).rejects.toThrow(/unchanged/)
  }
})

it('bounds file-read concurrency for large libraries', async () => {
  const { data, files } = seed()
  data.books = Array.from({ length: 500 }, (_, i) => ({ ...data.books[0], id: 'large-' + i }))
  let count = 0,
    max = 0
  const exported = await exportBackup(data, async () => {
    max = Math.max(max, ++count)
    await Promise.resolve()
    --count
    return files['guide-0']
  })
  expect(max).toBe(1)
  expect((await parseBackup(exported)).data.books).toHaveLength(500)
})
