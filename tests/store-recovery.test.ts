import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { vi, it, expect, afterEach } from 'vitest'
import { openLibrary } from '../src/store'
import { blank } from '../src/seed'
import { forgetEntries } from '../src/zettel/deletion'
afterEach(() => vi.unstubAllGlobals())
const item = (i: number) => ({
  id: 'recovery' + i,
  at: 10,
  note: {
    id: 'entry' + i,
    role: 'reference' as const,
    title: 'Recovery example ' + i,
    body: 'Fiction',
    source: { bookId: 'example', quote: 'Artificial ' + i, page: 1, entryId: 'entry' + i },
    tags: [],
    links: [],
    created: 1,
    updated: 1,
  },
})
it.each([127, 128, 129, 256, 257])(
  'clears a complete deleted entry list of %i after restart',
  async (n) => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    const session = await openLibrary()
    const data = { ...blank(), deletedEntries: Array.from({ length: n }, (_, i) => item(i)) }
    expect(await session.restore(session.snapshot().data, data, {}, 'replace')).toBe('saved')
    session.close()
    const again = await openLibrary()
    const before = again.snapshot().data
    expect(before.deletedEntries?.length).toBe(n)
    const cleared = forgetEntries(before, before.deletedEntries!)
    expect(await again.restore(before, cleared, {})).toBe('saved')
    again.close()
    const final = await openLibrary()
    expect(final.snapshot().data.deletedEntries).toEqual([])
    final.close()
  },
)
it('starting fresh drops every recovery block, including a partial final block', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  const store = await openLibrary()
  const data = { ...blank(), deletedEntries: Array.from({ length: 257 }, (_, i) => item(i)) }
  expect(await store.restore(store.snapshot().data, data, {}, 'replace')).toBe('saved')
  expect(await store.restore(store.snapshot().data, blank(), {}, 'replace')).toBe('saved')
  store.close()
  const empty = await openLibrary()
  expect(empty.snapshot().data).toEqual(blank())
  empty.close()
})
