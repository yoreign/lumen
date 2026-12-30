import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { it, expect, vi } from 'vitest'
import { assignAddresses } from '../src/zettel/branches'
import { separateMapSources } from '../src/maps/legacy'
import { seed } from '../src/seed'
import { parseBackup, exportBackup } from '../src/backup'
import { openLibrary } from '../src/store'

it('preserves nested v8 supporting steps, pin memos and reasons after restore, reload and re-export', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  const { data, files } = seed()
  const [a, b, c, d] = data.notes
  b.role = 'fleeting'
  c.role = 'reference'
  const board = data.boards[0]
  board.items = [{ id: 'item', noteId: c.id, lane: 'challenge', title: c.title, memo: 'Earlier memo' }]
  board.structure = {
    kind: 'train',
    steps: [
      { noteId: a.id },
      { noteId: b.id, reason: 'One', level: 1 },
      { noteId: c.id, level: 2, reason: 'Two' },
      { noteId: d.id, level: 3 },
    ],
  }
  const file = await exportBackup(data, async (id) => files[id])
  expect(await file.slice(0, 8).text()).toBe('LUMEN-8\n')
  const legacy = await parseBackup(file)
  const migrated = separateMapSources(legacy.data)
  expect(migrated.moved).toBe(2)
  expect(migrated.data.boards![0].items).toMatchObject([
    { noteId: c.id, memo: 'Earlier memo\n\nFormer step 3 · Two', lane: 'challenge' },
    { noteId: b.id, memo: 'Former step 2 · One', lane: 'support' },
  ])
  expect(migrated.data.boards![0].structure!.steps).toEqual([
    { noteId: a.id },
    { noteId: d.id, level: 1 },
  ])
  expect(separateMapSources(migrated.data).data).toBe(migrated.data)
  const before = await openLibrary()
  expect(await before.restore(before.snapshot().data, legacy.data, legacy.files, 'replace')).toBe(
    'saved',
  )
  before.close()
  const after = await openLibrary()
  const loaded = after.snapshot().data
  expect(loaded.boards![0].structure).toEqual(migrated.data.boards![0].structure)
  const next = { ...loaded, notes: assignAddresses(loaded.notes) }
  const latest = await exportBackup(next, after.getBlob)
  expect((await parseBackup(latest)).data).toEqual(next)
  after.close()
  vi.unstubAllGlobals()
})
