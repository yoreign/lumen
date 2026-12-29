import 'fake-indexeddb/auto'
import { it, expect } from 'vitest'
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
  await expect(parseBackup(await exportBackup(data, async (id) => files[id]))).rejects.toThrow()
})
