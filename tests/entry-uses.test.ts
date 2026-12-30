import { expect, it } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import { fromHighlight } from '../src/passages'
import { blank, seed } from '../src/seed'
import type { Highlight, Library, Note, Source } from '../src/types'
import { restoreVersion } from '../src/versions'
import { deleteEntry, entryUses, forgetEntries, hiddenEntries, resolveUse } from '../src/zettel/deletion'
import {
  ensureEntry,
  entryForSource,
  ownedMark,
  saveHighlight,
  sharedMark,
  sourcesOf,
} from '../src/zettel/references'

const {
  data: {
    books: [book],
  },
  files,
} = seed()
const read = async (id: string) => files[id]
const passage = { bookId: book.id, page: 1, start: 4, end: 11, quote: 'Example' }
const mark: Highlight = { ...passage, id: 'mark', color: 'yellow' }
const source = fromHighlight(mark)
const idea = (id: string, changes: Partial<Note> = {}): Note => ({
  id,
  title: id,
  body: 'Written by the reader',
  tags: [],
  links: [],
  created: 1,
  updated: 2,
  ...changes,
})
const comment = (id: string) =>
  idea(id, { role: 'reference', source, body: 'Separate comment for ' + id })
const library = (...notes: Note[]): Library => ({ ...blank(), books: [book], highlights: [mark], notes })
const roundTrip = async (data: Library) => (await parseBackup(await exportBackup(data, read))).data

it('keeps each old comment on a shared mark and retains the color until the last owner is removed', async () => {
  const old = await roundTrip(library(comment('one'), comment('two')))
  const [one, two] = old.notes
  expect(sharedMark(old, mark.id)).toBe(true)
  expect(entryForSource(old, source)).toBeUndefined()
  expect(entryForSource(old, passage)).toBeUndefined()
  for (const note of [one, two]) {
    expect(entryForSource(old, { ...source, entryId: note.id })).toBe(note)
    expect(ownedMark(old, note)).toBeUndefined()
    expect(entryUses(old, note)).toEqual([])
  }
  expect(ensureEntry(old, source).data).toBe(old)
  const tinted = saveHighlight(old, { ...mark, color: 'rose' })
  expect(tinted.notes).toEqual(old.notes)
  expect(tinted.highlights).toEqual([{ ...mark, color: 'rose', hidden: false }])
  const first = await roundTrip(deleteEntry(tinted, one))
  expect(first.notes).toEqual([two])
  expect(first.deletedEntries?.[0].note.body).toBe(one.body)
  expect(first.deletedEntries?.[0].highlight).toBeUndefined()
  expect(entryForSource(first, source)).toBe(first.notes[0])
  expect(ownedMark(first, first.notes[0])).toEqual({ ...mark, color: 'rose', hidden: false })
  const last = await roundTrip(deleteEntry(first, first.notes[0]))
  expect(last.highlights).toHaveLength(0)
  expect(last.deletedEntries?.[0].highlight?.color).toBe('rose')
  expect(last.deletedEntries?.map((e) => e.note.body)).toEqual([two.body, one.body])
})

it('conceals every older comment on a shared mark until the exercise is finished', () => {
  const data = library(comment('one'), comment('two'))
  data.flow = { passage: source, draft: 'An attempt', step: 1, started: 2 }
  for (const note of data.notes) {
    expect(hiddenEntries(data).get(note.id)?.kind).toBe('flow')
    expect(entryUses(data, note)).toEqual([expect.objectContaining({ kind: 'flow', hidden: true })])
    expect(deleteEntry(data, note)).toBe(data)
  }
})

it('rejects conflicting explicit mark owners and a mark that is both live and retired', async () => {
  const data = library(comment('one'), comment('two'))
  data.highlights = [{ ...mark, entryId: 'one' }]
  await expect(exportBackup(data, read)).rejects.toThrow()
  const first = library(comment('one'))
  const removed = deleteEntry(first, first.notes[0])
  await expect(exportBackup({ ...removed, highlights: [mark] }, read)).rejects.toThrow()
})

it('keeps a retired exact span in history only and never attaches it to a later highlight or repeated words', async () => {
  const repeated: Source = { ...passage, start: 20, end: 27 }
  const claim = idea('claim', {
    source: passage,
    body: 'First.[^1] Also.[^1] Later.[^2]',
    sources: [passage, repeated],
  })
  const data = await roundTrip(library(comment('one'), claim))
  const entry = data.notes[0]
  const [use] = entryUses(data, entry)
  expect(use.parts).toHaveLength(1)
  const resolved = resolveUse(data, entry, use, use.parts[0])
  const stale = resolved.noteHistory![0]
  expect(stale.note.source?.entryId).toBeUndefined()
  const deleted = await roundTrip(deleteEntry(resolved, entry))
  expect(deleted.noteHistory![0].note.source).toMatchObject({ ...passage, entryId: entry.id })
  const rehighlighted = saveHighlight(deleted, { ...mark, id: 'new' })
  expect(restoreVersion(rehighlighted, stale).note.sources).toEqual([repeated])
  const cleared = await roundTrip(forgetEntries(rehighlighted, rehighlighted.deletedEntries!))
  expect(cleared.deletedEntries).toEqual([])
  const historical = cleared.noteHistory![0].note
  expect(sourcesOf(historical)).toEqual([repeated])
  expect(historical.body).toBe('First. Also. Later.[^1]')
  for (const copy of [false, true]) {
    const restored = restoreVersion(cleared, stale, copy)
    expect(sourcesOf(restored.note)).toEqual([repeated])
    expect(restored.note.body).toBe(historical.body)
  }
})

it('does not infer a use from wording, title, loose location or a conflicting ID', () => {
  const entry = comment('one')
  const other = [
    { ...passage, entryId: 'retired' },
    { ...passage, highlightId: 'other' },
    { ...passage, page: 2 },
    { ...passage, end: undefined },
    { ...passage, start: 18, end: 25 },
    { ...passage, quote: 'Another' },
  ]
  const data = library(entry, idea('claim', { source: other[0], sources: other, body: 'one' }))
  expect(entryUses(data, entry)).toEqual([])
})

it.each(['outgoing', 'outgoingMention'])(
  'resolves a direct link and a written link independently, starting with %s',
  (kind) => {
    const note = idea('main')
    const entry = { ...comment('one'), links: [note.id], body: 'My [[main]] comment and [[other]].' }
    const data = library(entry, note)
    const [use] = entryUses(data, entry)
    expect(use.parts.map((p) => p.kind)).toEqual(['outgoing', 'outgoingMention'])
    expect(use.parts[1].context).toEqual([entry.body])
    const next = resolveUse(
      data,
      entry,
      use,
      use.parts.find((p) => p.kind === kind)!,
    )
    const revised = next.notes[0]
    expect(revised.body).toBe(kind === 'outgoing' ? entry.body : 'My main comment and [[other]].')
    expect(revised.links).toEqual(kind === 'outgoing' ? [] : [note.id])
    expect(deleteEntry(next, revised)).toBe(next)
    const [remaining] = entryUses(next, revised)
    expect(remaining.parts).toHaveLength(1)
    const resolved = resolveUse(next, revised, remaining, remaining.parts[0])
    expect(resolved.notes[0]).toMatchObject({ body: 'My main comment and [[other]].', links: [] })
    expect(entryUses(resolved, resolved.notes[0])).toHaveLength(0)
  },
)

it('does not unlink a namesake or a different source after the reader changes a citation', () => {
  const n = idea('n', { title: 'Shared' })
  const namesake = idea('other', { title: 'Shared' })
  const entry = { ...comment('first'), links: [n.id], body: '[[Shared]]' }
  const claim = idea('claim', { source })
  const data = library(entry, n, namesake, claim)
  const [direct, written, citation] = entryUses(data, entry)
  expect(written.id).toBe(namesake.id)
  expect(direct.parts.map((p) => p.kind)).toEqual(['outgoing'])
  const updated = resolveUse(data, entry, direct, direct.parts[0])
  expect(updated.notes[0].body).toBe('[[Shared]]')
  const changed = { ...data, notes: [entry, n, namesake, { ...claim, source: { ...passage, page: 2 } }] }
  expect(resolveUse(changed, entry, citation, citation.parts[0])).toBe(changed)
})
