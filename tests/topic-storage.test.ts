import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { afterEach, expect, it, vi } from 'vitest'
import { exportBackup, parseBackup, recoveryBackup } from '../src/backup'
import { detachChangedEdits, drafts, hold, reopenDraft } from '../src/drafts'
import { readMarkdown } from '../src/markdown'
import { blank, seed, starterOnly } from '../src/seed'
import { openLibrary } from '../src/store'
import type { Library, Note } from '../src/types'
import { restoreVersion, saveNote } from '../src/versions'
import { deleteEntry, restoreEntry } from '../src/zettel/deletion'
import { normalizeLibraryTopics } from '../src/zettel/libraryTopics'
import { fixtureArchive } from './backup-fixture'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const original: Note = {
  id: 'claim',
  title: 'A NASA Mission',
  body: 'Read #NASA and [[Apollo]] without changing my words.',
  tags: [' #NASA ', 'Space Flight', 'Nasa', '  ', 'ÉTOILES', 'space flight'],
  links: [],
  created: 1,
  updated: 2,
}
const canonical = ['nasa', 'space flight', 'étoiles']
const reference: Note = {
  ...original,
  id: 'entry',
  role: 'reference',
  source: { bookId: 'guide-0', page: 1, quote: 'The #NASA report.', entryId: 'entry' },
}
const history = [{ id: 'past', at: 3, kind: 'edit' as const, note: original }]
const deleted = [{ id: 'recovery', at: 4, note: reference }]

it('normalizes note topics once without changing prose, decks, book titles or curated maps', () => {
  const { data } = seed()
  expect(data.notes[0].tags).toEqual(['memory'])
  expect(data.cards[0].deck).toBe('Memory')
  expect(starterOnly(data)).toBe(true)
  const input: Library = {
    ...data,
    notes: [...data.notes, original],
    noteHistory: history,
    deletedEntries: deleted,
  }
  const result = normalizeLibraryTopics(input)
  expect(result.notes.at(-1)).toEqual({ ...original, tags: canonical })
  expect(result.noteHistory?.[0].note).toEqual({ ...original, tags: canonical })
  expect(result.deletedEntries?.[0].note).toEqual({ ...reference, tags: canonical })
  expect(original.tags[0]).toBe(' #NASA ')
  expect(result.notes[0]).toBe(input.notes[0])
  expect(result.books).toBe(input.books)
  expect(result.boards).toBe(input.boards)
  expect(result.cards).toBe(input.cards)
  expect(normalizeLibraryTopics(result)).toBe(result)
  const typed = { ...result, flow: { step: 1, draft: 'Typed #NASA', started: 1 } }
  expect(normalizeLibraryTopics(typed, result)).toBe(typed)
})

it('updates only affected blocks and history once, then normalizes writes and replacements', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  const first = await openLibrary()
  const start = first.snapshot().data
  await first.rememberBackupCheck(start, 100)
  first.close()

  const db = await openDB('lumen-library')
  const before = await db.get('revision', 'main')
  const notes = Array.from(
    { length: 128 },
    (_, i) => start.notes[i] ?? { ...original, id: 'unchanged-' + i, tags: canonical },
  )
  await db.put('parts', notes, ['notes', 0])
  await db.put('parts', [original], ['notes', 128])
  await db.put('parts', deleted, ['deletedEntries', 0])
  await db.put('working', { noteHistory: history }, 'noteHistory')
  const put = vi.spyOn(IDBObjectStore.prototype, 'put')
  const writes = () => put.mock.calls.map(([, key]) => key).filter((key) => key !== '$probe')
  const migrated = await openLibrary()
  expect(writes()).toEqual(['main', ['notes', 128], ['deletedEntries', 0], 'noteHistory'])
  expect(await db.get('revision', 'main')).toBe(before + 1)
  expect(await migrated.lastBackupCheck()).toEqual({ at: 100, changed: true })
  expect(await db.get('parts', ['notes', 0])).toEqual(notes)
  migrated.close()
  put.mockClear()
  const app = await openLibrary()
  expect(writes()).toEqual([])
  const loaded = app.snapshot().data
  expect(loaded.notes.at(-1)).toEqual({ ...original, tags: canonical })
  expect(loaded.noteHistory?.[0].note.tags).toEqual(canonical)
  expect(loaded.deletedEntries?.[0].note.tags).toEqual(canonical)
  app.write((d) => ({ ...d, notes: [...d.notes, { ...original, id: 'another', tags: ['UP'] }] }))
  expect(app.snapshot().data.notes.at(-1)?.tags).toEqual(['up'])
  await expect.poll(() => app.snapshot().status).toBe('saved')
  const target = { ...blank(), notes: [original], noteHistory: history, deletedEntries: deleted }
  expect(await app.restore(app.snapshot().data, target, {}, 'replace')).toBe('saved')
  app.close()
  const reopened = await openLibrary()
  expect(reopened.snapshot().data).toEqual(normalizeLibraryTopics(target))
  reopened.close()
  db.close()
})

it('leaves the old records and revision intact if the startup update fails', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  const app = await openLibrary()
  app.close()
  const db = await openDB('lumen-library')
  const before = await db.get('revision', 'main')
  await db.put('parts', [original], ['notes', 0])
  await db.put('working', { noteHistory: history }, 'noteHistory')
  const put = IDBObjectStore.prototype.put
  const fail = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (key === 'noteHistory') throw Error('Storage is full')
    return put.call(this, value, key)
  })
  await expect(openLibrary()).rejects.toThrow('Storage is full')
  fail.mockRestore()
  expect(await db.get('revision', 'main')).toBe(before)
  expect(await db.get('parts', ['notes', 0])).toEqual([original])
  expect(await db.get('working', 'noteHistory')).toEqual({ noteHistory: history })
  db.close()
  const retry = await openLibrary()
  expect(retry.snapshot().data.notes[0].tags).toEqual(canonical)
  retry.close()
})

it('verifies older backups as written and exports consistent normalized archives and recovery copies', async () => {
  const data = { ...blank(), notes: [original] }
  const legacy = await fixtureArchive(data, {})
  const bytes = await legacy.arrayBuffer()
  expect((await parseBackup(legacy)).data.notes[0]).toEqual({ ...original, tags: canonical })
  expect(await legacy.arrayBuffer()).toEqual(bytes)
  const damaged = new Blob([legacy.slice(0, -1), new Uint8Array(bytes.slice(-1)).map((x) => x ^ 1)])
  await expect(parseBackup(damaged)).rejects.toThrow(/incomplete/)
  const live = { ...data, noteHistory: history, deletedEntries: deleted }
  const get = async () => {
    throw Error('No attachments')
  }
  const archive = await exportBackup(live, get)
  const restored = await parseBackup(archive)
  expect(restored.data).toEqual(normalizeLibraryTopics(live))
  const reexport = await exportBackup(restored.data, get)
  expect(await reexport.arrayBuffer()).toEqual(await archive.arrayBuffer())
  expect(await (await recoveryBackup(live, get)).arrayBuffer()).toEqual(await archive.arrayBuffer())
})

it('keeps normalized topics on history restoration and deleted entry recovery', () => {
  const data = { ...blank(), notes: [original] }
  const saved = saveNote(data, original, { ...original, tags: canonical })
  expect(saved.noteHistory).toBeUndefined()
  const revised = saveNote(saved, saved.notes[0], { ...original, body: 'Revised', tags: ['WOODS'] })
  expect(revised.notes[0].tags).toEqual(['woods'])
  expect(restoreVersion(revised, revised.noteHistory![0]).note.tags).toEqual(canonical)
  const { books } = seed().data
  const hidden = deleteEntry({ ...blank(), books, notes: [reference] }, reference)
  expect(hidden.deletedEntries?.[0].note.tags).toEqual(canonical)
  expect(restoreEntry(hidden, hidden.deletedEntries![0]).notes[0].tags).toEqual(canonical)
})

it('resumes an older closed edit after a case-only topic migration without overlooking other edits', () => {
  const draft = { ...original, body: 'My unfinished #NASA paragraph.' }
  const prior = JSON.stringify([original.title, original.body, original.tags, null])
  let stored = JSON.stringify([{ key: 'old', kind: 'note', draft, original: prior }])
  vi.stubGlobal('sessionStorage', {
    getItem: () => stored,
    setItem: (_: string, value: string) => {
      stored = value
    },
  })
  const note = { ...original, tags: canonical }
  const data = { ...blank(), notes: [note] }
  expect(detachChangedEdits(data)).toBe(false)
  expect(reopenDraft({ kind: 'note', draft: note }, data)).toMatchObject({
    draft: { id: note.id, tags: canonical, body: draft.body },
  })
  expect(detachChangedEdits({ ...data, notes: [{ ...note, body: 'A later change' }] })).toBe(true)
  hold({ key: 'new', kind: 'note', draft })
  expect(drafts()[0].draft).toMatchObject({ tags: canonical, body: draft.body })
})

it('imports mixed-case topic metadata while leaving Markdown and the title untouched', async () => {
  const date = new Date(1).toISOString()
  const text = [
    '---',
    'title: "A NASA Mission"',
    'tags: ' + JSON.stringify(original.tags),
    'created: ' + date,
    'updated: ' + date,
    '---',
    original.body,
  ].join('\n')
  const { notes } = await readMarkdown([new File([text], 'A NASA Mission.md')], [])
  expect(notes[0]).toMatchObject({ title: original.title, body: original.body, tags: canonical })
})
