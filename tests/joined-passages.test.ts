import { crc32 } from 'node:zlib'
import { strFromU8, unzipSync } from 'fflate'
import { expect, it } from 'vitest'
import { estimateBackup, exportBackup, parseBackup, recoveryBackup } from '../src/backup'
import { citationIndex } from '../src/library/citations'
import { visibility } from '../src/assistant/visibility'
import { notesArchive } from '../src/markdown'
import { markColor, markTerms } from '../src/marks'
import { fromHighlight, joinPassages, passagePlace, samePassage, sameSource } from '../src/passages'
import { bookEntries, readingLog } from '../src/reader/bookLog'
import { blank, seed } from '../src/seed'
import { inspectBackup } from '../src/storage/verify'
import type { Highlight, Source } from '../src/types'
import { saveNote } from '../src/versions'
import { deleteEntry, restoreEntry } from '../src/zettel/deletion'
import { entryMark, renderEntryMark } from '../src/zettel/entryMark'
import { entryForSource, saveHighlight, setFlag, setMarkVisible } from '../src/zettel/references'

const {
  data: {
    books: [book],
  },
  files,
} = seed()
const read = async (id: string) => files[id]
const first: Source = { bookId: book.id, page: 1, quote: 'Start … here', start: 5, end: 17 }
const second: Source = { bookId: book.id, page: 1, quote: 'later', start: 33, end: 38 }
const third: Source = { bookId: book.id, page: 2, quote: 'again', start: 1, end: 6 }
const joined = joinPassages([third, second, first])!
const mark: Highlight = { ...joined, id: 'joined', color: 'blue', style: 'underline' }
const data = saveHighlight({ ...blank(), books: [book] }, mark)
const entry = data.notes[0]
const pencil = { color: 'red', style: 'underline', hidden: false } as const

it('previews an unmarked quotation, then binds one durable mark to the saved entry', async () => {
  const library = { ...blank(), books: [book] }
  const draft = { ...entry, source: first, body: 'Plain comment', tags: ['one'] }
  const plain = saveNote(library, undefined, draft)
  const saved = plain.notes[0]
  expect(entryMark(plain, saved.source)?.value.hidden).toBe(true)
  const preview = renderEntryMark(entryMark(plain, saved.source, pencil)!)
  expect(preview).toMatchObject({ ...pencil, ...first, entryId: saved.id })
  for (const edited of [
    saveNote(plain, saved, saved, pencil),
    saveNote(library, undefined, draft, pencil),
  ]) {
    expect(edited.notes).toHaveLength(1)
    expect(edited.highlights).toHaveLength(1)
    const [mark] = edited.highlights
    expect(mark.id).not.toBe(preview.id)
    expect(mark).toMatchObject({ ...pencil, ...first, entryId: saved.id })
    const [owner] = edited.notes
    expect(owner.source).toEqual(fromHighlight(mark))
    const hidden = saveNote(edited, owner, owner, { ...pencil, hidden: true })
    expect(hidden.highlights).toEqual([{ ...mark, hidden: true }])
    expect(hidden.notes).toEqual(edited.notes)
    expect(hidden.noteHistory).toBeUndefined()
    expect((await parseBackup(await exportBackup(hidden, read))).data).toEqual(hidden)
  }
  expect(plain.highlights).toHaveLength(0)
  expect(saved.source?.highlightId).toBeUndefined()
})

it('restyles all parts while preserving their original citation, flag and history', async () => {
  const idea = { ...entry, role: 'main' as const, id: 'idea', title: 'Idea' }
  const flagged = setFlag({ ...data, notes: [entry, idea] }, entry.id, true)
  const old = flagged.notes[0]
  const edited = saveNote(
    flagged,
    old,
    { ...old, body: 'Why this matters' },
    { ...pencil, style: 'highlight' },
  )
  expect(edited.highlights).toEqual([{ ...data.highlights[0], color: 'red', style: undefined }])
  expect(edited.notes[0]).toMatchObject({ flagged: true, source: old.source })
  expect(edited.noteHistory).toMatchObject([{ kind: 'edit', note: old }])
  expect(citationIndex(edited).get(mark.id)?.notes).toEqual([idea])
  expect((await parseBackup(await exportBackup(edited, read))).data).toEqual(edited)
  expect(data.highlights[0].style).toBe('underline')
})

it('offers style controls only for attached, matching reference passages', () => {
  for (const source of [
    { ...first, quote: '' },
    { ...first, start: undefined },
    { ...first, end: first.start },
    { ...first, bookId: 'gone' },
    { ...first, highlightId: mark.id },
    { ...first, highlightId: 'stale' },
    { ...entry.source!, entryId: 'different' },
  ])
    expect(entryMark(data, source)).toBeUndefined()
  const idea = { ...entry, role: 'main' as const, id: 'idea', title: 'Idea' }
  expect(saveNote(data, undefined, idea, pencil).highlights).toBe(data.highlights)
})

it('orders exact ranges within a book without parsing or absorbing printed ellipses', () => {
  expect(joined.quote).toBe('Start … here … later … again')
  expect(joined).toMatchObject({ bookId: book.id, page: 1, start: 5, end: 17 })
  expect(joined.parts).toHaveLength(3)
  expect(joined.parts!.map((p) => p.quote)).toEqual([first.quote, second.quote, third.quote])
  expect(fromHighlight(mark)).toEqual({ ...joined, highlightId: 'joined' })
  expect(entryForSource(data, first)).toBeUndefined()
  expect(entryForSource(data, joined)).toBe(entry)
  expect(bookEntries(book, data)).toHaveLength(1)
  expect(readingLog(book, bookEntries(book, data))).toContain('> ' + joined.quote)
})

it('labels only the quoted sections in the reader, reading log and Markdown archive', async () => {
  expect(passagePlace(joined, 'epub')).toBe('Sections 1, 2')
  expect(passagePlace(joined, 'pdf', 'short')).toBe('pp. 1, 2')
  const many = joinPassages([joined, { ...first, page: 5 }, { ...first, page: 7 }])!
  expect(passagePlace(many, 'epub')).toBe('Sections 1, 2 +2')
  expect(passagePlace(many, 'epub', 'export')).toBe('Sections 1, 2, 5, 7')
  expect(readingLog(book, bookEntries(book, data))).toContain('## Sections 1, 2')
  const files = unzipSync(new Uint8Array(await notesArchive(data).arrayBuffer()))
  const text = strFromU8(Object.values(files)[0])
  expect(text).toContain('## Sections 1, 2')
  expect(text).toContain('> ' + joined.quote)
})

it('conceals either part and the full quotation when recalling a joined answer', () => {
  const pending = visibility({ ...data, flow: { passage: joined, step: 1, draft: '', started: 1 } })
  expect(pending.source(first)).toBe(false)
  expect(pending.source(third)).toBe(false)
  expect(pending.source(joined)).toBe(false)
  expect(pending.text('the gap')).toBe(true)
  expect(visibility(data).source(joined)).toBe(true)
})

it('rejects overlaps, empty or incomplete ranges, duplicates and mixing books', () => {
  for (const s of [
    first,
    { ...first, start: 8 },
    { ...second, quote: ' ' },
    { ...second, end: undefined },
    { ...second, bookId: 'other' },
  ])
    expect(joinPassages([first, s])).toBeUndefined()
  expect(joinPassages([first])).toBeUndefined()
})

it('accepts an earlier page only when extending the original mark for its current owner', async () => {
  const initial = saveHighlight({ ...blank(), books: [book] }, { ...third, id: 'last', color: 'blue' })
  const old = initial.highlights[0]
  const next = { ...old, ...joined }
  expect(saveHighlight(initial, { ...next, entryId: 'different' })).toBe(initial)
  expect(saveHighlight(initial, { ...old, ...first })).toBe(initial)
  expect(saveHighlight(initial, { ...old, ...joinPassages([first, second])! })).toBe(initial)
  const extended = saveHighlight(initial, next)
  expect(extended.highlights).toHaveLength(1)
  expect(extended.notes).toHaveLength(1)
  expect(extended.notes[0]).toMatchObject({ id: old.entryId, source: fromHighlight(next) })
  expect((await parseBackup(await exportBackup(extended, read))).data).toEqual(extended)
})

it('keeps two equal quotations distinct when a later range repeats', () => {
  const alternate = joinPassages([first, { ...second, start: 40, end: 45 }, third])!
  expect(alternate.quote).toBe(joined.quote)
  expect(sameSource(joined, alternate)).toBe(false)
  expect(samePassage(joined, alternate)).toBe(false)
  expect(entryForSource(data, alternate)).toBeUndefined()
  const next = saveHighlight(data, { ...alternate, id: 'other', color: 'green' })
  expect(next.notes).toHaveLength(2)
  const idea = { ...entry, role: 'main' as const, id: 'idea', title: 'Idea', source: alternate }
  const uses = citationIndex({ ...next, notes: [...next.notes, idea] })
  expect(uses.get('joined')?.notes).toHaveLength(0)
  expect(uses.get('other')?.notes).toEqual([idea])
})

it('restyles, hides, deletes and restores one entry with all its exact ranges intact', async () => {
  const flagged = setFlag(data, entry.id, true)
  const updated = saveHighlight(flagged, { ...mark, id: 'another', color: 'red', style: undefined })
  expect(updated.highlights).toHaveLength(1)
  expect(updated.highlights[0]).toMatchObject({ id: 'joined', color: 'red', parts: joined.parts })
  expect(updated.notes).toHaveLength(1)
  expect(updated.notes[0].flagged).toBe(true)
  const hidden = setMarkVisible(flagged, entry.id, false)
  const removed = deleteEntry(hidden, hidden.notes[0])
  expect(removed.notes).toHaveLength(0)
  expect(removed.highlights).toHaveLength(0)
  const backup = await exportBackup(removed, read)
  expect(await backup.slice(0, 9).text()).toBe('LUMEN-10\n')
  expect((await inspectBackup(backup, () => {})).version).toBe(10)
  const parsed = await parseBackup(backup)
  expect(parsed.data).toEqual(removed)
  const restored = restoreEntry(parsed.data, parsed.data.deletedEntries![0])
  expect(restored.highlights[0]).toMatchObject({
    parts: joined.parts,
    style: 'underline',
    color: 'blue',
    hidden: true,
  })
  expect(restored.notes[0].source).toEqual(fromHighlight(restored.highlights[0]))
  expect((await parseBackup(await exportBackup(restored, read))).data).toEqual(restored)
})

it('preserves attachment bytes, detached citations and the recovery copy without a book', async () => {
  const backup = await exportBackup(data, read)
  const parsed = await parseBackup(backup)
  expect(parsed.data).toEqual(data)
  expect(await parsed.files[book.id].arrayBuffer()).toEqual(await files[book.id].arrayBuffer())
  const recovering = await recoveryBackup(data, async () => {
    throw Error('missing')
  })
  expect((await parseBackup(recovering)).data).toEqual({ ...data, books: [] })
  const detached = { ...blank(), flow: { passage: joined, step: 0, draft: '', started: 1 } }
  expect((await estimateBackup(detached)).version).toBe(10)
  expect((await parseBackup(await exportBackup(detached, read))).data).toEqual(detached)
})

it('declines malformed or mislabeled joined records before restore', async () => {
  for (const change of [
    { quote: 'wrong' },
    { end: 19 },
    { parts: joined.parts!.slice().reverse() },
    { parts: [] },
  ]) {
    const changed = { ...mark, ...change }
    await expect(exportBackup({ ...data, highlights: [changed] }, read)).rejects.toThrow()
  }
  const file = await exportBackup(data, read)
  const before = Buffer.concat([
    Buffer.from('LUMEN-9\n'),
    Buffer.from(await file.slice(9, -4).arrayBuffer()),
  ])
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(before))
  await expect(parseBackup(new Blob([before, checksum]))).rejects.toThrow()
})

it('keeps unchanged legacy backup bytes and accepts both old and new color names', async () => {
  for (const [old, color] of [
    ['mint', 'green'],
    ['rose', 'red'],
  ]) {
    const saved = saveHighlight({ ...blank(), books: [book] }, { ...first, id: 'old', color: old })
    expect(markColor(old)).toBe(color)
    expect(markTerms(saved.highlights[0])).toEqual(expect.arrayContaining([old, color]))
    const file = await exportBackup(saved, read)
    expect(await file.slice(0, 8).text()).toBe('LUMEN-9\n')
    const restored = await parseBackup(file)
    const [note] = restored.data.notes
    const current = entryMark(restored.data, note.source)!
    expect(current.value.color).toBe(color)
    const styled = saveNote(restored.data, note, note, { ...current.value, style: 'underline' })
    expect(styled.highlights).toEqual([{ ...saved.highlights[0], style: 'underline' }])
    expect(await (await exportBackup(restored.data, read)).arrayBuffer()).toEqual(
      await file.arrayBuffer(),
    )
  }
  expect(
    (
      await estimateBackup({
        ...blank(),
        highlights: [{ ...first, id: 'one', color: 'yellow', style: 'underline' }],
      })
    ).version,
  ).toBe(10)
})
