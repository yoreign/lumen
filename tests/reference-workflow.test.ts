import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, expect, it, vi } from 'vitest'
import { blank, seed } from '../src/seed'
import { saveNote, deleteNote, restoreVersion } from '../src/versions'
import { indexIdeas } from '../src/links'
import { assignAddresses } from '../src/zettel/branches'
import { createCard } from '../src/recall/create'
import {
  entryForSource,
  entrySource,
  saveHighlight,
  setFlag,
  setMarkVisible,
  usedEntries,
  ensureEntry,
  replaceCitation,
  addCitation,
  sourcesOf,
} from '../src/zettel/references'
import {
  entryUses,
  deleteEntry,
  restoreEntry,
  forgetEntries,
  resolveUse,
  recoveryConflict,
} from '../src/zettel/deletion'
import { inInbox } from '../src/zettel/roles'
import { exportBackup, parseBackup, backupCodec } from '../src/backup'
import { inventory } from '../src/storage/inventory'
import { openLibrary } from '../src/store'
import type { Highlight, Library, Note } from '../src/types'
const {
  data: { books },
  files,
} = seed()
const mark: Highlight = {
  bookId: books[0].id,
  page: 1,
  start: 4,
  end: 8,
  quote: 'Seed',
  id: 'first',
  color: 'yellow',
}
const example = (): Library => saveHighlight({ ...blank(), books: [books[0]] }, mark)
const idea = (id: string, fields: Partial<Note> = {}): Note => ({
  id,
  title: id,
  body: 'Claim',
  created: 1,
  updated: 1,
  tags: [],
  links: [],
  ...fields,
})
afterEach(() => vi.unstubAllGlobals())

it('keeps one entry per occurrence across highlight retries, recoloring, comments and Inbox filing', () => {
  let data = example()
  const first = data.notes[0]
  data = saveNote(data, first, { ...first, body: 'My own comment' })
  data = saveHighlight(data, { ...mark, color: 'rose', id: 'retry' })
  expect(data.notes).toHaveLength(1)
  expect(data.highlights).toHaveLength(1)
  expect(data.notes[0]).toMatchObject({
    id: first.id,
    body: 'My own comment',
    source: { entryId: first.id, highlightId: mark.id },
  })
  data = setMarkVisible(data, first.id, false)
  expect(data.highlights[0].hidden).toBe(true)
  data = saveHighlight(data, mark)
  expect(data.highlights[0].hidden).toBe(false)
  for (let i = 1; i < 10; i++)
    data = saveHighlight(data, {
      ...mark,
      id: 'h' + i,
      start: 4 + 10 * i,
      end: 8 + 10 * i,
      page: 1 + (i % 4),
    })
  for (const entry of data.notes.slice(1, 3))
    data = saveNote(data, entry, { ...entry, body: 'Other observation' })
  expect(data.notes.filter((n) => n.body)).toHaveLength(3)
  expect(data.notes.filter(inInbox)).toHaveLength(0)
  data = setFlag(data, first.id, true)
  data.notes = [...data.notes, idea('Jot', { role: 'fleeting' }), idea('Question', { role: 'fleeting' })]
  expect(inventory(data)).toMatchObject({
    Notes: 3,
    'Reference notes': 1,
    'Reference entries': 10,
    'Fleeting notes': 2,
  })
  expect(data.notes.filter(inInbox)).toHaveLength(3)
  // An older backup can have marks with no separate comment record.
  const unpaired = { ...data, notes: data.notes.slice(1) }
  expect(inventory(unpaired)).toMatchObject({
    Notes: 3,
    'Reference notes': 1,
    'Reference entries': 10,
  })
  const other = { ...mark, bookId: books[1].id, id: 'other-book' }
  expect(
    inventory({ ...data, books: books.slice(0, 2), highlights: [...data.highlights, other] }),
  ).toMatchObject({
    Notes: 4,
    'Reference notes': 2,
    'Reference entries': 11,
  })
  expect(usedEntries(data).size).toBe(0)
  expect(entryForSource(data, { bookId: mark.bookId, page: 1, quote: 'Seed' })).toBeUndefined()
  expect(entryForSource(data, { ...mark, entryId: 'missing' })).toBeUndefined()
  const selected = ensureEntry(data, { bookId: mark.bookId, page: 1, quote: 'Seed', start: 4, end: 8 })
  expect(selected.data).toBe(data)
  expect(selected.source.entryId).toBe(first.id)
})

it('renumbers markers by exact source, preserves author prose and keeps the support graph out of ideas', () => {
  let data = saveHighlight(example(), { ...mark, page: 2, id: 'second' })
  const [first, second] = data.notes
  const one = entrySource(first)!,
    two = entrySource(second)!
  const claim = addCitation(
    addCitation(idea('Water', { body: 'Dry.[^1] Still dry.[^1] Wet.[^2]' }), one),
    two,
  )
  expect(addCitation(claim, one)).toBe(claim)
  data.notes = [...data.notes, claim, idea('Other', { source: one, links: [first.id] })]
  expect([...usedEntries(data)]).toEqual(expect.arrayContaining([first.id, second.id]))
  expect(indexIdeas(data.notes).edges).toEqual([])
  expect(indexIdeas(data.notes).byId.size).toBe(2)
  expect(replaceCitation(claim, 0)).toMatchObject({
    body: 'Dry. Still dry. Wet.[^1]',
    source: two,
    sources: [two],
  })
  expect(replaceCitation(claim, 0, two)).toMatchObject({
    body: 'Dry.[^1] Still dry.[^1] Wet.[^1]',
    source: two,
    sources: [two],
  })
  expect(replaceCitation(claim, 1, one)).toMatchObject({
    body: 'Dry.[^1] Still dry.[^1] Wet.[^1]',
    source: one,
    sources: [one],
  })
})

it('requires manual resolution of every distinct link, origin, mention, pin and citation, then preserves schedule and history', async () => {
  let data = saveHighlight(example(), { ...mark, page: 2, id: 'second' })
  const [first, second] = data.notes
  const one = entrySource(first)!
  const claim = addCitation(
    idea('Observation', { body: 'Seed.[^1] Seed.[^1] [[' + first.title + ']]', links: [first.id] }),
    one,
  )
  const card = createCard(
    { id: 'f', deck: 'Test', front: 'Recall?', back: 'Seed', source: one, noteId: first.id },
    1,
  )
  data = {
    ...data,
    notes: [...data.notes, claim],
    cards: [card],
    boards: [
      {
        id: 'board',
        title: 'Plant',
        items: [{ id: 'pin', title: 'Seed', source: one, lane: 'question', memo: 'My writing' }],
        draft: 'Keep my draft',
        created: 1,
        updated: 1,
      },
    ],
  }
  const uses = entryUses(data, first)
  expect(uses.map((u) => u.parts.length)).toEqual([3, 2, 1])
  expect(uses[0].parts[0].context).toHaveLength(2)
  expect(deleteNote(data, first.id)).toBe(data)
  expect(deleteEntry(data, first)).toBe(data)
  for (let i = 0; i < 6; i++) {
    const u = entryUses(data, first)[0]
    data = resolveUse(data, first, u, u.parts[0], u.parts[0].kind === 'citation' ? second : undefined)
    if (i < 5) expect(deleteEntry(data, first)).toBe(data)
  }
  expect(data.cards[0]).toMatchObject({
    front: card.front,
    back: card.back,
    due: card.due,
    source: { entryId: second.id },
  })
  expect(data.cards[0].noteId).toBeUndefined()
  expect(data.boards![0]).toMatchObject({ draft: 'Keep my draft', items: [{ memo: 'My writing' }] })
  expect(data.notes[2].body).toBe('Seed.[^1] Seed.[^1] Seed')
  const previous = data.noteHistory!.at(-1)!
  data = deleteEntry(data, first)
  expect(data.notes).toHaveLength(2)
  expect(data.highlights.map((h) => h.id)).toEqual(['second'])
  const restored = restoreVersion(data, previous)
  expect(sourcesOf(restored.note)).toHaveLength(0)
  const next = restoreEntry(data, data.deletedEntries![0])
  expect(next.notes.at(-1)!.id).not.toBe(first.id)
  expect(next.notes[1].source?.entryId).toBe(second.id)
  expect(entryUses(next, next.notes.at(-1)!)).toEqual([])
})

it('keeps independent deletion records beyond the rolling limit, backup and clear history, never overwriting a newer comment', async () => {
  let data = saveHighlight(example(), { ...mark, page: 2, id: 'second' })
  const [first, second] = data.notes
  data = saveNote(data, first, { ...first, body: 'Old comment' })
  data = deleteEntry(data, data.notes[0])
  data = deleteEntry(data, second)
  data = saveNote(data, undefined, idea('Main'))
  for (let i = 0; i < 55; i++)
    data = saveNote(data, data.notes[0], { ...data.notes[0], body: String(i) })
  expect(data.noteHistory).toHaveLength(50)
  data.noteHistory = undefined
  data.notes = assignAddresses(data.notes)
  const backup = await exportBackup(data, async (id) => files[id])
  expect(await backup.slice(0, 8).text()).toBe('LUMEN-9\n')
  const parsed = await parseBackup(backup)
  expect(parsed.data).toEqual(data)
  data = forgetEntries(parsed.data, [parsed.data.deletedEntries![0]])
  expect(data.deletedEntries).toHaveLength(1)
  const saved = data.deletedEntries![0]
  data = saveHighlight(data, { ...mark, id: 'new' })
  const latest = data.notes.at(-1)!
  data = saveNote(data, latest, { ...latest, body: 'Current comment' })
  expect(recoveryConflict(data, saved)?.body).toBe('Current comment')
  expect(restoreEntry(data, saved)).toBe(data)
  expect(restoreEntry(data, saved, true).notes.at(-1)?.body).toBe('Current comment\n\nOld comment')
  const { estimateBackup } = backupCodec()
  expect(
    (await estimateBackup({ ...data, notes: [...data.notes, idea('bad', { address: '1.1' })] })).version,
  ).toBeNull()
})

it('blocks appending only at the exact passage currently concealed by an exercise', () => {
  const repeated = { ...mark, id: 'second', start: 24, end: 28 }
  let data: Library = { ...blank(), books: [books[0]] }
  for (const passage of [mark, repeated]) {
    data = saveHighlight(data, passage)
    const entry = data.notes[0]
    data = saveNote(data, entry, { ...entry, body: 'Old comment' })
    data = deleteEntry(data, data.notes[0])
  }
  const [second, first] = data.deletedEntries!
  data = saveHighlight(data, { ...mark, id: 'new-first' })
  data = saveHighlight(data, { ...repeated, id: 'new-second' })
  data.flow = { passage: data.notes[0].source, draft: 'Recall', started: 2, step: 1 }
  expect(restoreEntry(data, first, true)).toBe(data)
  expect(restoreEntry(data, second, true).notes[1].body).toBe('Old comment')
  data.flow = { ...data.flow, passage: data.notes[1].source }
  expect(restoreEntry(data, second, true)).toBe(data)
  expect(restoreEntry(data, first, true).notes[0].body).toBe('Old comment')
})

it('requires finishing active recall and rechecks hidden evidence', () => {
  const data = example()
  const n = data.notes[0]
  data.flow = { passage: n.source, draft: 'Try', started: 2, step: 1 }
  data.boards = [
    {
      id: 'b',
      title: 'Hidden',
      draft: '',
      hidden: true,
      created: 1,
      updated: 2,
      items: [{ id: 'q', title: 'Secret', lane: 'support', noteId: n.id }],
    },
  ]
  expect(deleteEntry(data, n)).toBe(data)
  const uses = entryUses(data, n)
  expect(uses.every((x) => x.hidden)).toBe(true)
  expect(JSON.stringify(uses)).not.toContain('Secret')
  expect(resolveUse(data, n, uses[0], uses[0].parts[0])).toBe(data)
})

it('does not delete an entry if the revision changed in another tab or a write fails', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  const a = await openLibrary()
  const d = example()
  expect(await a.restore(a.snapshot().data, d, { [books[0].id]: files[books[0].id] }, 'replace')).toBe(
    'saved',
  )
  const b = await openLibrary()
  const stale = b.snapshot().data
  const next = deleteEntry(stale, stale.notes[0])
  const failing = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
    throw new DOMException('Full', 'QuotaExceededError')
  })
  expect(await b.restore(stale, next, {})).toBe('failed')
  failing.mockRestore()
  expect(b.snapshot().data).toBe(stale)
  const claimed = { ...d, notes: [...d.notes, idea('New link', { links: [d.notes[0].id] })] }
  expect(await a.restore(d, claimed, {})).toBe('saved')
  expect(await b.restore(stale, next, {})).toBe('changed')
  b.close()
  a.close()
  const c = await openLibrary()
  expect(c.snapshot().data).toEqual(claimed)
  c.close()
})

it('asks about descendants separately and keeps their original addresses after detaching', () => {
  const notes = assignAddresses([
    idea('Earlier'),
    idea('Branch A', { predecessor: 'Earlier' }),
    idea('Branch B', { predecessor: 'Earlier' }),
    idea('Later', { predecessor: 'Branch A' }),
  ])
  const data = { ...blank(), notes }
  expect(deleteNote(data, 'Earlier')).toBe(data)
  const result = deleteNote(data, 'Earlier', true)
  expect(result.notes.map((n) => [n.predecessor, n.address])).toEqual([
    [undefined, '1.1a'],
    [undefined, '1.1b'],
    ['Branch A', '1.1a1'],
  ])
  expect(assignAddresses(result.notes)).toEqual(result.notes)
})

it('keeps old mentions plain after deleting, purging and re-highlighting the same words', () => {
  let data = example()
  const first = data.notes[0]
  const citation = addCitation(
    idea('Main', { body: 'Saved [[' + first.title + ']][^1].' }),
    entrySource(first)!,
  )
  data.notes = [first, citation]
  data = saveNote(data, citation, {
    ...citation,
    body: 'Edited.',
    source: undefined,
    sources: undefined,
  })
  data = deleteEntry(data, first)
  data = forgetEntries(data, data.deletedEntries!)
  data = saveHighlight(data, mark)
  const restored = restoreVersion(data, data.noteHistory![0])
  expect(restored.note.body).toBe('Saved Seed.')
  expect(restored.note.source).toBeUndefined()
  expect(usedEntries(restored.data).size).toBe(0)
})

it('refuses duplicate entry identities, mismatched marks and ambiguous source order at the archive boundary', async () => {
  const data = example()
  const first = data.notes[0]
  const check = async (d: Library) => expect((await backupCodec().estimateBackup(d)).version).toBeNull()
  await check({ ...data, notes: [first, { ...first, id: 'different' }] })
  await check({ ...data, highlights: [{ ...data.highlights[0], id: 'wrong' }] })
  await check({
    ...data,
    notes: [
      first,
      idea('Broken', { source: first.source, sources: [{ ...first.source!, quote: 'Changed' }] }),
    ],
  })
})
