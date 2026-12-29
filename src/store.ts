import { openDB, type DBSchema } from 'idb'
import type { Library, Write } from './types'
import { seed } from './seed'

interface Database extends DBSchema {
  library: { key: string; value: { data: Library; revision: number } }
  books: { key: string; value: Blob }
}
const db = () =>
  openDB<Database>('lumen-library', 1, {
    upgrade(db) {
      db.createObjectStore('library')
      db.createObjectStore('books')
    },
  })
export async function getBlob(id: string) {
  const conn = await db()
  try {
    const blob = await conn.get('books', id)
    if (!blob) throw Error('Book file unavailable. Restore a backup to read it.')
    return blob
  } finally {
    conn.close()
  }
}

export type Status = 'saved' | 'saving' | 'conflict' | 'failed'
/** Serial transactions include both book bytes and the manifest. Check revision
 * inside the write transaction so two tabs cannot silently overwrite edits. */
export async function openLibrary() {
  const conn = await db()
  const tx = conn.transaction(['library', 'books'], 'readwrite')
  const library = tx.objectStore('library')
  let stored = await library.get('main')
  if (!stored) {
    const { data, files } = seed()
    stored = { data, revision: 1 }
    for (const [key, file] of Object.entries(files))
      void tx
        .objectStore('books')
        .put(file, key)
        .catch(() => {})
    void library.put(stored, 'main').catch(() => {})
  }
  await tx.done
  let { data, revision } = stored
  let status: Status = 'saved'
  let snapshot = { data, status: status as Status }
  const listeners = new Set<() => void>()
  const notify = (next: Status) => {
    status = next
    snapshot = { data, status }
    listeners.forEach((fn) => fn())
  }
  let writing = false
  let pending: Record<string, Blob> = {}
  const flush = async () => {
    if (writing || status === 'conflict') return
    writing = true
    try {
      do {
        const target = data,
          files = { ...pending }
        const batch = conn.transaction(['library', 'books'], 'readwrite')
        const table = batch.objectStore('library')
        const current = await table.get('main')
        if (current?.revision !== revision) {
          notify('conflict')
          return
        }
        const ops: Promise<unknown>[] = [
          batch.done,
          table.put({ data: target, revision: revision + 1 }, 'main'),
        ]
        const blobs = batch.objectStore('books')
        for (const b of current.data.books)
          if (!target.books.some((x) => x.id === b.id)) ops.push(blobs.delete(b.id))
        for (const b of target.books) if (files[b.id]) ops.push(blobs.put(files[b.id], b.id))
        await Promise.all(ops)
        revision++
        for (const [key, val] of Object.entries(files)) if (pending[key] === val) delete pending[key]
        if (target === data) notify('saved')
      } while (status === 'saving')
    } catch (err) {
      console.error(err)
      notify('failed')
    } finally {
      writing = false
    }
  }
  const write: Write = (update, files) => {
    const next = update(data)
    if (data === next && !files) return
    data = next
    if (files) pending = { ...pending, ...files }
    if (status === 'conflict') {
      notify('conflict')
      return
    }
    notify('saving')
    void flush()
  }
  return {
    write,
    retry: () => {
      if (status !== 'conflict') {
        notify('saving')
        void flush()
      }
    },
    getBlob: async (id: string) => pending[id] ?? getBlob(id),
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    snapshot: () => snapshot,
    close: () => conn.close(),
  }
}
export type Store = Awaited<ReturnType<typeof openLibrary>>
