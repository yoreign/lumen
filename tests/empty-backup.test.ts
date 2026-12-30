import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import { blank, toggleExamples } from '../src/seed'
import { compareBackup } from '../src/storage/verify'
import { openLibrary, type Store } from '../src/store'
import type { Board, Library } from '../src/types'

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()))
afterEach(() => vi.unstubAllGlobals())

async function reopen(app: Store, file: Blob) {
  const before = app.snapshot().data
  app.close()
  const next = await openLibrary()
  const data = next.snapshot().data
  expect(await compareBackup(file, data, next, new AbortController().signal, () => {})).toBe('identical')
  expect(data.boards).toEqual(before.boards)
  expect(data.noteHistory).toEqual(before.noteHistory)
  return next
}

it('keeps exact classic and framed backups after removing examples', async () => {
  let app = await openLibrary()
  const initial = app.snapshot().data
  const clean = toggleExamples(initial)
  expect(await app.restore(initial, clean.data, clean.files)).toBe('saved')
  const classic = await exportBackup(clean.data, app.getBlob)
  expect(await classic.slice(0, 8).text()).toBe('LUMEN-3\n')
  app = await reopen(app, classic)
  // A v8 entry has no main-note branch address.
  const { address: _address, ...legacy } = initial.notes[0]
  app.write((data) => ({ ...data, notes: [{ ...legacy, id: 'mine', role: 'reference' }] }))
  await expect.poll(() => app.snapshot().status).toBe('saved')
  const framed = await exportBackup(app.snapshot().data, app.getBlob)
  expect(await framed.slice(0, 8).text()).toBe('LUMEN-8\n')
  app = await reopen(app, framed)
  app.close()
})

it('keeps a verified backup exact after deleting the last board and reopening', async () => {
  let app = await openLibrary()
  app.write((data) => ({ ...data, boards: [] }))
  await expect.poll(() => app.snapshot().status).toBe('saved')
  const data = app.snapshot().data
  const file = await exportBackup(data, app.getBlob)
  expect(await compareBackup(file, data, app, new AbortController().signal, () => {})).toBe('identical')
  const at = Date.now()
  expect(await app.rememberBackupCheck(data, at)).toBe(true)
  app = await reopen(app, file)
  expect(await app.lastBackupCheck()).toEqual({ at, changed: false })
  app.close()
})

it('distinguishes empty and absent lists when adding, clearing and replacing boards', async () => {
  let app = await openLibrary()
  const board: Board = { id: 'b', title: 'Claim', created: 1, updated: 1, items: [], draft: '' }
  const map: Board = { ...board, id: 'm', structure: { kind: 'hub', steps: [] } }
  const history = [{ id: 'h', kind: 'delete' as const, note: app.snapshot().data.notes[0], at: 2 }]
  const changes: Partial<Library>[] = [
    {},
    { boards: [], noteHistory: [] },
    { boards: [board, map], noteHistory: history },
    { boards: [], noteHistory: [] },
    { noteHistory: [] },
    { boards: [map] },
    {},
  ]
  for (const change of changes) {
    const file = await exportBackup({ ...blank(), ...change }, app.getBlob)
    const { data, files } = await parseBackup(file)
    expect(await app.restore(app.snapshot().data, data, files, 'replace')).toBe('saved')
    app = await reopen(app, file)
  }
  app.close()
})
