import { separateMapSources } from './maps/legacy'
import { openDB, type DBSchema, type IDBPObjectStore, type IDBPTransaction } from 'idb'
import type { Library, Write } from './types'
import { assignAddresses } from './zettel/branches'
import { normalizeLibraryTopics } from './zettel/libraryTopics'
import { seed, blank } from './seed'
import { trial } from './edition'

const groups = ['books', 'cards', 'notes', 'highlights', 'logs', 'boards', 'deletedEntries'] as const
type Group = (typeof groups)[number]
const BLOCK = 128
const fields = ['positions', 'flow', 'noteHistory', 'dailyNew', 'comparison', 'forecast'] as const
interface Database extends DBSchema {
  revision: { key: string; value: number }
  parts: { key: [Group, number]; value: NonNullable<Library[Group]> }
  working: { key: string; value: Partial<Pick<Library, (typeof fields)[number]>> }
  library: { key: string; value: { data: Library; revision: number } }
  books: { key: string; value: Blob | { bytes: ArrayBuffer; type: string } }
}
const stores = ['library', 'revision', 'parts', 'working', 'books'] as const
// Older writers can silently flatten sources or lose the recovery archive.
// Version 6 closes their connections without discarding any existing records.
const db = (blocked: (() => void) | undefined, disconnect: () => void) =>
  openDB<Database>('lumen-library', 6, {
    blocked,
    upgrade(db, version, _, transaction) {
      // The open request reports upgrade failures to the caller. idb also
      // exposes a separate transaction promise which rejects on cancellation.
      void transaction.done.catch(() => {})
      const required = version === 0 ? [] : version === 1 ? (['library', 'books'] as const) : stores
      if (required.some((name) => !db.objectStoreNames.contains(name))) {
        // An incomplete existing database must never look like a new one.
        transaction.abort()
        return
      }
      for (const name of stores) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name)
    },
    blocking(_version, _newVersion, event) {
      ;(event.target as IDBDatabase).close()
      disconnect()
    },
    terminated: disconnect,
  })

type Queue = (request: Promise<unknown>) => void
// A synchronous error (such as an unsupported structured clone) does not
// abort requests already queued in IndexedDB. Abort before yielding, then
// consume all request rejections so a failed restore cannot replace part of
// the previous library.
async function writeBatch(
  transaction: { readonly done: Promise<void>; abort(): void },
  enqueue: (add: Queue) => void,
) {
  const writes: Promise<unknown>[] = [transaction.done]
  try {
    enqueue((request) => writes.push(request))
  } catch (error) {
    try {
      transaction.abort()
    } catch {
      /* The browser already aborted. */
    }
    await Promise.allSettled(writes)
    throw error
  }
  await Promise.all(writes)
}

// Immutable arrays let a grade update a single card block and the tail of
// history, regardless of total collection size. No object cloning for untouched
// blocks. Separate tiny Flow writes from the much larger library content.
function changedBlocks(
  add: Queue,
  table: IDBPObjectStore<
    Database,
    Array<'books' | 'library' | 'parts' | 'revision' | 'working'>,
    'parts',
    'readwrite'
  >,
  previous: Library,
  next: Library,
) {
  for (const key of groups) {
    if (previous[key] === next[key]) continue
    // Each board includes a live writing area. Keep other boards out of these keystroke writes.
    const size = key === 'boards' ? 1 : BLOCK
    const old = previous[key] ?? [],
      items = next[key] ?? []
    let first = 0
    // Optional groups use an empty first block to preserve an explicit []
    // across reloads so the next backup still matches byte for byte.
    if ((key === 'boards' || key === 'deletedEntries') && !items.length) {
      add(next[key] ? table.put([], [key, 0]) : table.delete([key, 0]))
      first = size
    }
    for (let i = first; i < Math.max(items.length, old.length); i += size) {
      if (i >= items.length) {
        add(table.delete([key, i]))
        continue
      }
      const end = Math.min(items.length, i + size)
      if (end === Math.min(old.length, i + size)) {
        let j = i
        while (j < end && items[j] === old[j]) j++
        if (j === end) continue
      }
      add(table.put(items.slice(i, end), [key, i]))
    }
  }
}
// Books and card images share the file store. Updating ordinary metadata
// never rewrites image bytes. Removing the last reference reclaims the file.
function fileIds(data: Library) {
  const ids = new Set(data.books.map((b) => b.id))
  for (const card of data.cards) if (card.figure) ids.add(card.figure.id)
  return ids
}
async function getBlob(conn: Awaited<ReturnType<typeof db>>, id: string) {
  const blob = await conn.get('books', id)
  if (!blob)
    throw Error(
      (id.startsWith('fig-') ? 'Diagram' : 'Book') + ' file unavailable. Restore a backup to read it.',
    )
  return blob instanceof Blob ? blob : new Blob([blob.bytes], { type: blob.type })
}

// Some WebKit storage modes accept structured objects but reject Blob values.
// Probe an isolated key before opening the first library transaction. Preserve
// Blob-backed books on browsers where they can stay on disk during a restore.
async function supportsFiles(conn: Awaited<ReturnType<typeof db>>) {
  try {
    const probe = conn.transaction('books', 'readwrite')
    await writeBatch(probe, (add) => {
      add(probe.store.put(new Blob(['test']), '$probe'))
      add(probe.store.delete('$probe'))
    })
    return true
  } catch (error) {
    // A full disk says nothing about Blob support. Leave existing files
    // readable and let a real write report the quota failure if necessary.
    return error instanceof DOMException && error.name === 'QuotaExceededError'
  }
}
async function encodeFiles(files: Record<string, Blob>, native: boolean) {
  const result: Record<string, Database['books']['value']> = {}
  for (const [key, file] of Object.entries(files)) {
    result[key] = native ? file : { bytes: await file.arrayBuffer(), type: file.type }
  }
  return result
}

async function readLibrary(tx: IDBPTransaction<Database, typeof stores, 'readonly' | 'readwrite'>) {
  const data = blank()
  const parts = tx.objectStore('parts')
  const working = tx.objectStore('working')
  const cursor = await parts.openCursor()
  for (let row = cursor; row; row = await row.continue()) {
    const [key, index] = row.key
    const list: unknown[] = (data[key] ??= [])
    if (list.length !== index) throw Error('Incomplete library records')
    list.push(...row.value)
  }
  Object.assign(data, ...(await Promise.all(fields.map((key) => working.get(key)))))
  return data
}

function revisionChannel() {
  if (trial) return
  try {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window)
      return new BroadcastChannel('lumen-revision')
  } catch {
    // Browsers can allow IndexedDB while blocking cross-tab messaging.
  }
}

function validLegacyManifest({ revision, data }: Database['library']['value']) {
  return (
    Number.isSafeInteger(revision) &&
    revision >= 1 &&
    !!data?.positions &&
    groups.every(
      (key) =>
        Array.isArray(data[key]) ||
        ((key === 'boards' || key === 'deletedEntries') && data[key] === undefined),
    )
  )
}

async function loadLibrary(conn: Awaited<ReturnType<typeof db>>) {
  const native = await supportsFiles(conn)
  const starter =
    (await conn.getKey('revision', 'main')) || (await conn.getKey('library', 'main'))
      ? undefined
      : seed()
  const initialFiles = starter ? await encodeFiles(starter.files, native) : {}
  const tx = conn.transaction(stores, 'readwrite')
  // A request can reject before execution reaches the normal await of
  // tx.done. Observe that second rejection without suppressing either error.
  void tx.done.catch(() => {})
  const meta = tx.objectStore('revision')
  const parts = tx.objectStore('parts')
  const working = tx.objectStore('working')
  const saved = await meta.get('main')
  let revision: number
  let data: Library
  if (saved !== undefined) {
    if (!Number.isSafeInteger(saved) || saved < 1) throw Error('Invalid library revision')
    revision = saved
    data = await readLibrary(tx)
    // A single transaction keeps the live notes, history and recovery
    // records consistent. Opening an already normalized library writes nothing.
    const adapted = normalizeLibraryTopics(separateMapSources(data).data)
    if (adapted !== data) {
      revision++
      await writeBatch(tx, (add) => {
        add(meta.put(revision, 'main'))
        changedBlocks(add, parts, data, adapted)
        if (adapted.noteHistory !== data.noteHistory)
          add(working.put({ noteHistory: adapted.noteHistory }, 'noteHistory'))
      })
      data = adapted
    }
  } else {
    // A failed v1 conversion can leave an intact manifest in a newer
    // schema. Retry it atomically, but never seed over surviving records.
    const old = await tx.objectStore('library').get('main')
    const initial = old ?? starter
    if (
      !initial ||
      (await parts.count()) ||
      (await working.count()) ||
      (!old && (await tx.objectStore('books').count()))
    )
      throw Error('Missing library revision')
    if (old && !validLegacyManifest(old)) throw Error('Invalid library manifest')
    data = old
      ? normalizeLibraryTopics(separateMapSources(initial.data).data)
      : { ...initial.data, notes: assignAddresses(initial.data.notes) }
    revision = (old?.revision ?? 0) + 1
    await writeBatch(tx, (add) => {
      add(meta.put(revision, 'main'))
      for (const key of fields) if (data[key] !== undefined) add(working.put({ [key]: data[key] }, key))
      changedBlocks(add, parts, blank(), data)
      add(tx.objectStore('library').delete('main'))
      for (const [id, file] of Object.entries(old ? {} : initialFiles))
        add(tx.objectStore('books').put(file, id))
    })
  }
  await tx.done
  return { native, revision, data }
}

export type Status = 'saved' | 'saving' | 'conflict' | 'failed' | 'restoring'
/** Serial transactions include both book bytes and the manifest. Check revision
 * inside the write transaction so two tabs cannot silently overwrite edits. */
export async function openLibrary(onBlocked?: () => void) {
  let disconnected = false
  let onDisconnect: (() => void) | undefined
  const conn = await db(onBlocked, () => {
    disconnected = true
    onDisconnect?.()
  })
  let { native, revision, data } = await loadLibrary(conn).catch((error) => {
    conn.close()
    throw error
  })
  const channel = revisionChannel()
  let committed = data
  let status: Status = disconnected ? 'failed' : 'saved'
  let snapshot = { data, status: status as Status, disconnected }
  const listeners = new Set<() => void>()
  const notify = (next: Status) => {
    // A transaction already in progress may still complete after close().
    // Its result must never make this obsolete tab look writable again.
    status = disconnected ? 'failed' : next
    snapshot = { data, status, disconnected }
    listeners.forEach((fn) => fn())
  }
  onDisconnect = () => {
    channel?.close()
    if (status !== 'restoring') notify('failed')
  }
  let writing = false
  let pending: Record<string, Blob> = {}
  function announce() {
    try {
      channel?.postMessage(revision)
    } catch {
      /* Other tabs also check on focus. */
    }
  }
  async function commit(target: Library, files: Record<string, Blob>, operation?: 'update' | 'replace') {
    const encoded = await encodeFiles(files, native)
    const batch = conn.transaction(
      ['revision', 'parts', 'working', 'books'],
      'readwrite',
      operation ? { durability: 'strict' } : undefined,
    )
    void batch.done.catch(() => {})
    const table = batch.objectStore('revision')
    if ((await table.get('main')) !== revision) {
      await batch.done
      return false
    }
    await writeBatch(batch, (add) => {
      add(table.put(revision + 1, 'main'))
      if (operation === 'replace') {
        add(table.delete('checkedRevision'))
        add(table.delete('checkedAt'))
      }
      changedBlocks(add, batch.objectStore('parts'), committed, target)
      const working = batch.objectStore('working')
      for (const key of fields) {
        if (committed[key] === target[key]) continue
        add(target[key] === undefined ? working.delete(key) : working.put({ [key]: target[key] }, key))
      }
      if (
        committed.books !== target.books ||
        committed.cards !== target.cards ||
        Object.keys(files).length
      ) {
        const blobs = batch.objectStore('books')
        const ids = fileIds(target)
        for (const id of fileIds(committed)) if (!ids.has(id)) add(blobs.delete(id))
        for (const [id, file] of Object.entries(encoded)) if (ids.has(id)) add(blobs.put(file, id))
      }
    })
    revision++
    committed = target
    return true
  }
  // Only ordinary edits publish optimistically. Keep the previous library and
  // its files visible to the store until the replacement transaction commits.
  // If the transaction fails, there is nothing to undo or retry from memory.
  async function restore(
    source: Library,
    target: Library,
    files: Record<string, Blob>,
    operation: 'update' | 'replace' = 'update',
  ): Promise<'saved' | 'changed' | 'failed'> {
    if (source !== data || status !== 'saved' || writing) return 'changed'
    writing = true
    notify('restoring')
    try {
      target = normalizeLibraryTopics(target, data)
      if (!(await commit(target, files, operation))) return 'changed'
      data = target
      announce()
      return 'saved'
    } catch {
      return 'failed'
    } finally {
      writing = false
      notify('saved')
    }
  }
  const flush = async () => {
    if (writing || status === 'conflict') return
    writing = true
    try {
      do {
        const target = data,
          files = { ...pending }
        if (!(await commit(target, files))) {
          notify('conflict')
          return
        }
        for (const [key, val] of Object.entries(files)) if (pending[key] === val) delete pending[key]
        if (target === data) {
          notify('saved')
          announce()
        }
      } while (status === 'saving')
    } catch (err) {
      console.error(err)
      notify('failed')
    } finally {
      writing = false
    }
  }
  const write: Write = (update, files) => {
    // Editing is locked during a replacement. Ignore late position callbacks
    // from the reader that was closed when the restore began.
    if (status === 'restoring') return
    const next = normalizeLibraryTopics(update(data), data)
    if (data === next && !files) return
    data = next
    if (files) pending = { ...pending, ...files }
    if (disconnected || status === 'conflict') {
      notify(status)
      return
    }
    notify('saving')
    void flush()
  }
  // A backup reads files one by one, possibly across a restore in another
  // tab. Only release the archive if both the tab and the on-disk revision
  // stayed put. Unsaved tabs can still export their own recovery snapshots.
  async function prepareBackup(
    source: Library,
    build: () => Promise<Blob>,
    recoverPending?: (read: (id: string) => Promise<Blob>) => Promise<Blob>,
  ) {
    const start = snapshot
    if (start.data !== source || start.status === 'saving') return
    let before
    try {
      before = await conn.get('revision', 'main')
    } catch (error) {
      // An upgrade in another tab closes this connection. The old tab may
      // still have edits and files that have never reached the database.
      if (!(error instanceof DOMException && error.name === 'InvalidStateError')) throw error
      if (!recoverPending)
        throw Error(
          'The library connection closed. Download a recovery copy before reloading. It can only include records and files held in this tab.',
        )
      if (snapshot !== start) return
      const result = await recoverPending(async (id) => {
        if (!pending[id]) throw Error('File unavailable in this tab.')
        return pending[id]
      })
      return snapshot === start ? result : undefined
    }
    if (
      start.status === 'restoring' ||
      snapshot !== start ||
      (start.status === 'saved' && before !== revision)
    )
      return
    const result = await build()
    if ((await conn.get('revision', 'main')) === before && snapshot === start) return result
  }
  // The learner can remember the date of a full comparison. Keep only
  // local metadata, separate from the library bytes that were compared.
  async function rememberBackupCheck(source: Library, at: number) {
    if (source !== data || status !== 'saved' || writing) return false
    const start = snapshot
    const tx = conn.transaction('revision', 'readwrite')
    void tx.done.catch(() => {})
    const [current, previous, time] = await Promise.all([
      tx.store.get('main'),
      tx.store.get('checkedRevision'),
      tx.store.get('checkedAt'),
    ])
    if (current !== revision || start !== snapshot) {
      await tx.done
      return false
    }
    // An older comparison can be confirmed after a newer one in another tab.
    await writeBatch(tx, (add) => {
      add(tx.store.put(revision, 'checkedRevision'))
      add(tx.store.put(previous === revision && time && time > at ? time : at, 'checkedAt'))
    })
    return true
  }
  async function lastBackupCheck() {
    const tx = conn.transaction('revision', 'readonly')
    const [current, checked, at] = await Promise.all([
      tx.store.get('main'),
      tx.store.get('checkedRevision'),
      tx.store.get('checkedAt'),
      tx.done,
    ])
    if (
      !current ||
      !checked ||
      checked > current ||
      checked > revision ||
      !at ||
      !Number.isFinite(new Date(at).getTime())
    )
      return
    return { at, changed: checked < current }
  }
  // Synchronize idle workspaces. An editor or active review detaches the
  // observer; a write that raced with another tab still faces the revision
  // check in the transaction above. Messages contain only the revision.
  function followChanges(onUpdate: (next: Library) => void) {
    let closed = false
    let timer: number | undefined
    const available = () => !closed && !writing && status === 'saved' && !document.hidden
    async function pull() {
      if (!available()) return
      const tx = conn.transaction(stores, 'readonly')
      void tx.done.catch(() => {})
      const latest = await tx.objectStore('revision').get('main')
      if (!latest || latest <= revision) return
      const next = normalizeLibraryTopics(await readLibrary(tx))
      await tx.done
      if (!available() || latest <= revision) return
      onUpdate(next)
      revision = latest
      data = committed = next
      notify('saved')
    }
    const sync = () =>
      void pull().catch((err) => console.warn('Could not refresh the library from this browser.', err))
    const schedule = () => {
      clearTimeout(timer)
      timer = window.setTimeout(sync, 130)
    }
    channel?.addEventListener('message', schedule)
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('focus', sync)
    sync()
    return () => {
      closed = true
      clearTimeout(timer)
      channel?.removeEventListener('message', schedule)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('focus', sync)
    }
  }
  return {
    write,
    restore,
    prepareBackup,
    rememberBackupCheck,
    lastBackupCheck,
    followChanges,
    nativeBookFiles: native,
    retry: () => {
      if (!disconnected && status !== 'conflict' && status !== 'restoring') {
        notify('saving')
        void flush()
      }
    },
    getBlob: async (id: string) => pending[id] ?? getBlob(conn, id),
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    snapshot: () => snapshot,
    // Derived queues can wait for a durable citation before advancing.
    committed: () => committed,
    close: () => {
      channel?.close()
      conn.close()
    },
  }
}
export type Store = Awaited<ReturnType<typeof openLibrary>>
