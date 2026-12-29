import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { afterEach, expect, it, vi } from 'vitest'
import { exportBackup, parseBackup, recoveryBackup } from '../src/backup'
import { openLibrary, type Store } from '../src/store'
import { seed } from '../src/seed'

const tabs: Store[] = []
async function tab() {
  const store = await openLibrary()
  tabs.push(store)
  return store
}
afterEach(async () => {
  vi.restoreAllMocks()
  tabs.splice(0).forEach((store) => store.close())
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase('lumen-library')
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
})

it('holds a backup if a restore replaces files under the same IDs during collection', async () => {
  const source = await tab()
  const other = await tab()
  const { data, files } = seed()
  const old = source.snapshot().data
  const id = old.books[1].id
  const next = { ...data, books: data.books.map((b) => (b.id === id ? { ...data.books[2], id } : b)) }
  const result = await source.prepareBackup(old, () =>
    exportBackup(old, async (key) => {
      if (key === id) {
        other.write(() => next, { ...files, [id]: files[data.books[2].id] })
        await expect.poll(() => other.snapshot().status).toBe('saved')
      }
      return source.getBlob(key)
    }),
  )
  expect(result).toBeUndefined()
  const build = vi.fn(async () => new Blob())
  expect(await source.prepareBackup(old, build)).toBeUndefined()
  expect(build).not.toHaveBeenCalled()

  const fresh = await tab()
  const copy = await fresh.prepareBackup(fresh.snapshot().data, () =>
    exportBackup(fresh.snapshot().data, fresh.getBlob),
  )
  const restored = await parseBackup(copy!)
  expect(restored.data.books[1].title).toBe(data.books[2].title)
  expect(await restored.files[id].arrayBuffer()).toEqual(await files[data.books[2].id].arrayBuffer())
})

it('rolls back a late abort and keeps the interrupted replacement recoverable after a competing save', async () => {
  const source = await tab()
  const old = source.snapshot().data
  const previousBytes = await (await source.getBlob('guide-0')).arrayBuffer()
  const { data, files } = seed()
  const replacement = {
    ...data,
    books: [{ ...data.books[0], id: 'replacement' }],
    notes: Array.from({ length: 257 }, (_, i) => ({
      ...data.notes[0],
      id: 'note-' + i,
      title: 'Observation ' + i,
    })),
    dailyNew: 7,
    flow: { noteId: 'note-1', step: 1, draft: 'Provisional answer', started: 123 },
  }

  // The browser has accepted the last file request. Abort before the transaction
  // commits to exercise the asynchronous failure path across all object stores.
  const put = IDBObjectStore.prototype.put
  const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    const request = put.call(this, value, key)
    if (this.name === 'books' && key === 'replacement')
      request.addEventListener('success', () => this.transaction.abort(), { once: true })
    return request
  })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  source.write(() => replacement, { replacement: files['guide-0'] })
  await expect.poll(() => source.snapshot().status).toBe('failed')
  spy.mockRestore()
  log.mockRestore()
  const other = await tab()
  expect(other.snapshot().data).toEqual(old)
  await expect(other.getBlob('replacement')).rejects.toThrow()
  expect(await (await other.getBlob('guide-0')).arrayBuffer()).toEqual(previousBytes)

  const recover = async () => {
    const archive = await source.prepareBackup(replacement, () =>
      exportBackup(replacement, source.getBlob),
    )
    const copy = await parseBackup(archive!)
    expect(copy.data).toEqual(replacement)
    expect(await copy.files.replacement.arrayBuffer()).toEqual(await files['guide-0'].arrayBuffer())
  }
  await recover()
  other.write((d) => ({ ...d, dailyNew: 9 }))
  await expect.poll(() => other.snapshot().status).toBe('saved')
  source.retry()
  await expect.poll(() => source.snapshot().status).toBe('conflict')
  await recover()
  const reopened = await tab()
  expect(reopened.snapshot().data).toEqual({ ...old, dailyNew: 9 })
})

it('blocks an export when this tab updates its own snapshot', async () => {
  const source = await tab()
  const original = source.snapshot().data
  const archive = await source.prepareBackup(original, async () => {
    const file = await exportBackup(original, source.getBlob)
    source.write((d) => ({ ...d, dailyNew: 11 }))
    return file
  })
  expect(archive).toBeUndefined()
  await expect.poll(() => source.snapshot().status).toBe('saved')
  const build = vi.fn(async () => new Blob())
  expect(await source.prepareBackup(original, build)).toBeUndefined()
  expect(build).not.toHaveBeenCalled()
})

it('limits recovery after a database upgrade to the disconnected tab and its pending files', async () => {
  const source = await tab()
  const old = source.snapshot().data
  const upgrade = await openDB('lumen-library', 3)
  upgrade.close()
  const { files } = seed()
  const pending = { ...old.books[0], id: 'pending', title: 'A new book in this tab' }
  const copy = { ...old, books: [...old.books, pending], dailyNew: 6 }
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  source.write(() => copy, { pending: files['guide-0'] })
  await expect.poll(() => source.snapshot().status).toBe('failed')
  log.mockRestore()

  const normal = vi.fn(async () => new Blob())
  await expect(source.prepareBackup(copy, normal)).rejects.toThrow(/connection closed/i)
  const archive = await source.prepareBackup(copy, normal, (read) => recoveryBackup(copy, read))
  expect(normal).not.toHaveBeenCalled()
  const recovered = await parseBackup(archive!)
  expect(recovered.data).toEqual({ ...copy, books: [pending] })
  expect(await recovered.files.pending.arrayBuffer()).toEqual(await files['guide-0'].arrayBuffer())
})
