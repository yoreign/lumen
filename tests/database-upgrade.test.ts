import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { readFileSync } from 'node:fs'
import { openDB } from 'idb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newComparison } from '../src/lab/model'
import { gradeCard } from '../src/recall/fsrs'
import { seed } from '../src/seed'
import { openLibrary } from '../src/store'

const name = 'lumen-library'
const stores = ['library', 'books', 'revision', 'parts', 'working']
const prior = [2, 3, 4, 5, 6] as const
type PriorVersion = (typeof prior)[number]
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory())
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// Encode the historical layouts independently of the current writer.
function historical(version: 1 | PriorVersion, names = version === 1 ? stores.slice(0, 2) : stores) {
  return openDB(name, version, {
    upgrade(db) {
      for (const store of names) db.createObjectStore(store)
    },
  })
}

async function blockLibrary(version: PriorVersion) {
  const { data, files } = seed()
  for (const board of data.boards) delete board.structure
  const diagram = 'fig-recall'
  files[diagram] = new Blob([new Uint8Array(readFileSync('public/icon-192.png'))], { type: 'image/png' })
  data.notes = Array.from(
    { length: 129 },
    (_, i) =>
      data.notes[i] ?? {
        ...data.notes[1],
        id: 'entry-' + i,
        title: 'Observation ' + i,
        tags: ['methods', 'review'],
      },
  )
  data.cards = Array.from({ length: 257 }, (_, i) => ({
    ...data.cards[i % data.cards.length],
    id: 'prompt-' + i,
    front: 'Prompt ' + i,
  }))
  const { card, log } = gradeCard(data.cards[0], 3)
  data.cards[0] = card
  data.logs = [log]
  data.cards[128].figure = {
    id: diagram,
    width: 192,
    height: 192,
    masks: [{ x: 0, y: 0.2, w: 0.4, h: 0.5 }],
  }
  data.books[0].fraction = 0.375
  data.books[0].bookmarks = [{ page: 2, fraction: 0.15, label: 'Compare these claims' }]
  data.highlights = [{ ...data.notes[0].source!, id: 'mark', color: 'yellow' }]
  data.boards!.push({ ...data.boards![0], id: 'other-board', draft: 'Keep my counterexample.' })
  data.dailyNew = 7
  data.positions = { 'idea-0': { x: -2, y: 41 } }
  data.flow = { noteId: 'idea-0', step: 1, draft: 'Reconstruct the idea.', started: 5000 }
  if (version >= 4) data.flow.laterQuestion = 'An unfinished question'
  data.noteHistory = [{ id: 'last-edit', kind: 'edit', at: 1000, note: data.notes[0] }]
  data.comparison = newComparison()

  const db = await historical(version)
  const bytes = await files[diagram].arrayBuffer()
  const tx = db.transaction(stores, 'readwrite')
  const writes = [tx.objectStore('revision').put(42, 'main')]
  for (const field of ['books', 'notes', 'cards', 'highlights', 'logs', 'boards'] as const) {
    const size = field === 'boards' ? 1 : 128
    const list = data[field]!
    for (let i = 0; i < list.length; i += size)
      writes.push(tx.objectStore('parts').put(list.slice(i, i + size), [field, i]))
  }
  for (const field of ['dailyNew', 'positions', 'flow', 'noteHistory', 'comparison'] as const)
    writes.push(tx.objectStore('working').put({ [field]: data[field] }, field))
  for (const [id, file] of Object.entries(files))
    writes.push(tx.objectStore('books').put(id === diagram ? { bytes, type: file.type } : file, id))
  await Promise.all([...writes, tx.done])
  return { db, data, files }
}

it.each(prior)('protects v%i records in place and refuses earlier writers', async (version) => {
  const { db, data, files } = await blockLibrary(version)
  const before = await db.getAllKeys('parts')
  // Released tabs close automatically on versionchange.
  db.addEventListener('versionchange', () => db.close())
  const create = vi.spyOn(IDBDatabase.prototype, 'createObjectStore')
  const remove = vi.spyOn(IDBDatabase.prototype, 'deleteObjectStore')
  const put = vi.spyOn(IDBObjectStore.prototype, 'put')
  const app = await openLibrary()
  expect(create).not.toHaveBeenCalled()
  expect(remove).not.toHaveBeenCalled()
  // Opening probes Blob support without rewriting already normalized records.
  expect(put.mock.calls.every(([, key]) => key === '$probe')).toBe(true)
  expect(app.snapshot()).toEqual({ data, status: 'saved', disconnected: false })
  for (const [id, file] of Object.entries(files)) {
    const saved = await app.getBlob(id)
    expect(saved.type).toBe(file.type)
    expect(await saved.arrayBuffer()).toEqual(await file.arrayBuffer())
  }
  const disk = await openDB(name)
  expect(disk.version).toBe(7)
  expect(await disk.get('revision', 'main')).toBe(42)
  expect(await disk.getAllKeys('parts')).toEqual(before)
  const notes = data.notes.map((note, i) =>
    i === 128
      ? { ...note, question: 'What did I learn?', role: 'fleeting' as const, filed: false }
      : note,
  )
  const flow = { ...data.flow!, laterQuestion: 'Where would I use this?' }
  const structure = { kind: 'train' as const, steps: [{ noteId: notes[127].id }] }
  const boards = data.boards.map((board, i) => (i === 1 ? { ...board, structure } : board))
  app.write((current) => ({ ...current, notes, flow, boards }))
  await expect.poll(() => app.snapshot().status).toBe('saved')
  expect(await disk.get('revision', 'main')).toBe(43)
  disk.close()
  app.close()
  for (const writer of [1, ...prior])
    await expect(openDB(name, writer)).rejects.toMatchObject({ name: 'VersionError' })
  const again = await openLibrary()
  expect(again.snapshot().data).toEqual({ ...data, notes, flow, boards })
  again.close()
})

it.each(prior)('waits for a held v%i writer and reads its last commit', async (version) => {
  const { db, data } = await blockLibrary(version)
  const blocked = vi.fn()
  const waiting = openLibrary(blocked)
  try {
    await expect.poll(() => blocked.mock.calls.length).toBe(1)
    const tx = db.transaction(['working', 'revision'], 'readwrite')
    await Promise.all([
      tx.objectStore('working').put({ dailyNew: 5 }, 'dailyNew'),
      tx.objectStore('revision').put(43, 'main'),
      tx.done,
    ])
  } finally {
    db.close()
  }
  const app = await waiting
  expect(app.snapshot().data).toEqual({ ...data, dailyNew: 5 })
  app.close()
})

it('keeps the v1 manifest and files intact after an aborted conversion and retries on reopen', async () => {
  const {
    data: { boards: _, ...data },
    files,
  } = seed()
  const db = await historical(1)
  await db.put('library', { data, revision: 9 }, 'main')
  for (const [id, file] of Object.entries(files)) await db.put('books', file, id)
  db.close()
  const put = IDBObjectStore.prototype.put
  const fail = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    const request = put.call(this, value, key)
    if (this.name === 'parts' && Array.isArray(key) && key[0] === 'notes')
      request.addEventListener('success', () => this.transaction.abort(), { once: true })
    return request
  })
  await expect(openLibrary()).rejects.toMatchObject({ name: 'AbortError' })
  fail.mockRestore()
  const intact = await openDB(name)
  expect(await intact.get('library', 'main')).toEqual({ data, revision: 9 })
  for (const store of ['parts', 'working', 'revision']) expect(await intact.count(store)).toBe(0)
  intact.close()
  const app = await openLibrary()
  expect(app.snapshot().data).toEqual(data)
  for (const [id, file] of Object.entries(files))
    expect(await (await app.getBlob(id)).arrayBuffer()).toEqual(await file.arrayBuffer())
  app.close()
  const migrated = await openDB(name)
  expect(await migrated.get('revision', 'main')).toBe(10)
  expect(await migrated.count('library')).toBe(0)
  migrated.close()
})

it.each(prior)('leaves an incomplete v%i schema and its version intact', async (version) => {
  const db = await historical(
    version,
    stores.filter((s) => s !== 'working'),
  )
  await db.put('revision', 19, 'main')
  db.close()
  await expect(openLibrary()).rejects.toMatchObject({ name: 'AbortError' })
  const original = await openDB(name, version)
  expect(original.objectStoreNames.contains('working')).toBe(false)
  expect(await original.get('revision', 'main')).toBe(19)
  original.close()
})

it('preserves a partial v1 manifest instead of converting it to an empty library', async () => {
  const partial = { revision: 9, data: { positions: {}, notes: [seed().data.notes[0]] } }
  const db = await historical(1)
  await db.put('library', partial, 'main')
  db.close()
  await expect(openLibrary()).rejects.toThrow(/Invalid library manifest/)
  const untouched = await openDB(name)
  expect(await untouched.get('library', 'main')).toEqual(partial)
  expect(await untouched.count('revision')).toBe(0)
  untouched.close()
})

it.each(prior)('never seeds over surviving v%i blocks with no revision', async (version) => {
  const { db, data } = await blockLibrary(version)
  await db.delete('revision', 'main')
  db.close()
  await expect(openLibrary()).rejects.toThrow(/Missing library revision/)
  const untouched = await openDB(name)
  expect(await untouched.get('parts', ['notes', 0])).toEqual(data.notes.slice(0, 128))
  expect(await untouched.count('revision')).toBe(0)
  untouched.close()
})

it('keeps disconnected tabs marked unsaved even after a queued transaction completes', async () => {
  const app = await openLibrary()
  const held = await openDB(name, 7)
  const reader = held.transaction('revision')
  let hold = true
  function read() {
    if (hold) void reader.store.get('main').then(read)
  }
  read()
  app.write((data) => ({ ...data, dailyNew: 11 }))
  // Drain the first write into the existing connection before requesting v8.
  await Promise.resolve()
  const upgrading = openDB(name, 8)
  try {
    await expect.poll(() => app.snapshot().disconnected).toBe(true)
  } finally {
    hold = false
    held.close()
  }
  const future = await upgrading
  expect(app.snapshot().status).toBe('failed')
  const pending = new Blob(['only in this tab'])
  app.write((data) => ({ ...data, dailyNew: 22 }), { pending })
  app.retry()
  expect(app.snapshot()).toMatchObject({ status: 'failed', disconnected: true, data: { dailyNew: 22 } })
  expect(await app.getBlob('pending')).toBe(pending)
  const current = app.snapshot().data
  expect(await app.restore(current, seed().data, {})).toBe('changed')
  await expect(openLibrary()).rejects.toMatchObject({ name: 'VersionError' })
  expect(await future.get('working', 'dailyNew')).toEqual({ dailyNew: 11 })
  expect(await future.count('books', 'pending')).toBe(0)
  future.close()
  app.close()
})

it('requires a fresh connection after a future upgrade is canceled', async () => {
  const tab = await openLibrary()
  const saved = tab.snapshot().data
  const canceled = openDB(name, 8, {
    upgrade(_db, _from, _to, tx) {
      void tx.done.catch(() => {})
      tx.abort()
    },
  })
  await expect(canceled).rejects.toMatchObject({ name: 'AbortError' })
  expect(tab.snapshot().disconnected).toBe(true)
  tab.write((data) => ({ ...data, notes: [] }))
  expect(tab.snapshot().status).toBe('failed')
  const reopened = await openLibrary()
  expect(reopened.snapshot()).toEqual({ data: saved, status: 'saved', disconnected: false })
  tab.close()
  reopened.close()
})
