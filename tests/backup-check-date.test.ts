import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { openLibrary } from '../src/store'
import { blank } from '../src/seed'

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
const at = Date.UTC(2026, 1, 1)

it('records only opt-in metadata, without advancing the revision or invalidating another writer', async () => {
  const app = await openLibrary()
  const second = await openLibrary()
  const original = app.snapshot()
  expect(await app.lastBackupCheck()).toBeUndefined()
  expect(await app.rememberBackupCheck(original.data, at)).toBe(true)
  expect(app.snapshot()).toBe(original)
  expect(await second.lastBackupCheck()).toEqual({ at, changed: false })
  second.write((d) => ({ ...d, dailyNew: 4 }))
  await expect.poll(() => second.snapshot().status).toBe('saved')
  expect(await app.rememberBackupCheck(original.data, at + 1)).toBe(false)
  expect(await app.lastBackupCheck()).toEqual({ at, changed: true })
  expect(await second.lastBackupCheck()).toEqual({ at, changed: true })
  second.close()
  app.close()
  const reopen = await openLibrary()
  expect(reopen.snapshot().data.dailyNew).toBe(4)
  expect(await reopen.lastBackupCheck()).toEqual({ at, changed: true })
  reopen.close()
})

it('refuses a pending edit and only forgets a prior match after a complete replacement', async () => {
  const app = await openLibrary()
  const original = app.snapshot().data
  expect(await app.rememberBackupCheck(original, at)).toBe(true)
  app.write((d) => ({ ...d, dailyNew: 7 }))
  expect(await app.rememberBackupCheck(app.snapshot().data, at + 1)).toBe(false)
  await expect.poll(() => app.snapshot().status).toBe('saved')
  expect(await app.rememberBackupCheck(original, at + 2)).toBe(false)
  expect(await app.restore(original, blank(), {}, 'replace')).toBe('changed')
  expect(await app.lastBackupCheck()).toEqual({ at, changed: true })
  const now = app.snapshot().data
  expect(await app.restore(now, { ...now, notes: [...now.notes] }, {})).toBe('saved')
  expect(await app.lastBackupCheck()).toEqual({ at, changed: true })
  expect(await app.restore(app.snapshot().data, blank(), {}, 'replace')).toBe('saved')
  expect(await app.lastBackupCheck()).toBeUndefined()
  app.close()
})

it('does not expose a partial check if a browser rejects a metadata write', async () => {
  const app = await openLibrary()
  const data = app.snapshot().data
  expect(await app.rememberBackupCheck(data, at)).toBe(true)
  app.write((d) => ({ ...d, dailyNew: 2 }))
  await expect.poll(() => app.snapshot().status).toBe('saved')
  const real = IDBObjectStore.prototype.put
  const patch = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (key === 'checkedAt') throw new DOMException('Full', 'QuotaExceededError')
    return real.call(this, value, key)
  })
  await expect(app.rememberBackupCheck(app.snapshot().data, at + 1)).rejects.toThrow('Full')
  patch.mockRestore()
  expect(await app.lastBackupCheck()).toEqual({ at, changed: true })
  const db = await openDB('lumen-library')
  expect(await db.get('revision', 'checkedAt')).toBe(at)
  db.close()
  app.close()
})

it('does not replace the date with an older comparison from an idle tab', async () => {
  const idle = await openLibrary()
  const active = await openLibrary()
  expect(await active.rememberBackupCheck(active.snapshot().data, at + 10)).toBe(true)
  expect(await idle.rememberBackupCheck(idle.snapshot().data, at)).toBe(true)
  expect(await idle.lastBackupCheck()).toEqual({ at: at + 10, changed: false })
  idle.close()
  active.close()
})

it('never shows a newer library’s check alongside an older unrefreshed tab', async () => {
  const idle = await openLibrary()
  const current = await openLibrary()
  expect(await current.restore(current.snapshot().data, blank(), {}, 'replace')).toBe('saved')
  expect(await current.rememberBackupCheck(current.snapshot().data, at)).toBe(true)
  expect(await idle.lastBackupCheck()).toBeUndefined()
  expect(await current.lastBackupCheck()).toEqual({ at, changed: false })
  idle.close()
  current.close()
})

it('observes aborted revision reads without losing library access or leaving an unhandled rejection', async () => {
  const app = await openLibrary()
  const before = app.snapshot().data
  const get = IDBObjectStore.prototype.get
  const spy = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (
    this: IDBObjectStore,
    key,
  ) {
    const request = get.call(this, key)
    if (this.name === 'revision' && key === 'main')
      request.addEventListener('success', () => this.transaction.abort(), { once: true })
    return request
  })
  await expect(app.rememberBackupCheck(before, at)).rejects.toBeDefined()
  expect(await app.restore(before, blank(), {}, 'replace')).toBe('failed')
  spy.mockRestore()
  expect(app.snapshot().data).toBe(before)
  expect(await app.lastBackupCheck()).toBeUndefined()
  app.close()
})
