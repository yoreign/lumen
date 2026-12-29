import { expect, test } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import { createCard } from '../src/recall/scheduler'
import { blank } from '../src/seed'
import type { Note } from '../src/types'
import { deleteNote, restoreVersion, saveNote, setNoteLink } from '../src/versions'

const original: Note = {
  id: 'a',
  title: 'Helix',
  body: 'A curve in three dimensions.',
  tags: ['Geometry'],
  links: ['b'],
  source: { bookId: 'book', page: 2, quote: 'A space curve.' },
  created: 1,
  updated: 2,
}
const peer: Note = {
  id: 'b',
  title: 'Spring',
  body: 'See [[Helix]].',
  tags: [],
  links: ['a'],
  created: 3,
  updated: 4,
}
const makeLibrary = () => ({ ...blank(), notes: [original, peer] })

test('manual links are undoable, without extra snapshots for invalid or redundant actions', () => {
  const d = makeLibrary()
  expect(setNoteLink(d, 'a', 'a')).toBe(d)
  expect(setNoteLink(d, 'a', 'missing')).toBe(d)
  expect(setNoteLink(d, 'a', 'b')).toBe(d)
  const removed = setNoteLink(d, 'a', 'b', false)
  expect(removed.notes[0].links).toEqual([])
  expect(setNoteLink(removed, 'a', 'b', false)).toBe(removed)
  const linked = setNoteLink(removed, 'a', 'b')
  expect(linked.notes[0].links).toEqual(['b'])
  expect(linked.notes[1]).toBe(peer)
  expect(linked.noteHistory!.map((v) => v.note.links)).toEqual([[], ['b']])
  const undone = restoreVersion(linked, linked.noteHistory![0])
  expect(undone.note.links).toEqual([])
})

test('creation, pin and timestamp changes are silent, each content field preserves the prior version', () => {
  const d = saveNote(blank(), undefined, original)
  expect(d.noteHistory).toBeUndefined()
  const clone = structuredClone(original)
  expect(saveNote(d, original, { ...clone, pinned: true, updated: 3 }).noteHistory).toBeUndefined()
  for (const change of [
    { title: 'Twist' },
    { body: '' },
    { tags: [] },
    { links: [] },
    { source: undefined },
    { source: { ...original.source!, start: 3, end: 7 } },
  ]) {
    const updated = saveNote(d, original, { ...original, ...change })
    expect(updated.noteHistory).toMatchObject([{ kind: 'edit', note: original }])
  }
  expect(deleteNote(d, 'missing')).toBe(d)
})

test('restoring an edit keeps the pin, follows wiki renames in both directions and can be undone', () => {
  const edited = { ...original, title: 'Helical curve', body: 'Revision', pinned: true }
  const d = saveNote(makeLibrary(), original, edited)
  expect(d.notes[1].body).toBe('See [[Helical curve]].')
  const restored = restoreVersion(d, d.noteHistory![0])
  expect(restored.note).toMatchObject({ ...original, pinned: true, updated: expect.any(Number) })
  expect(restored.data.notes[1]).toEqual(peer)
  expect(restored.data.noteHistory![0].note).toEqual(edited)
  const undone = restoreVersion(restored.data, restored.data.noteHistory![0])
  expect(undone.data.notes[0].body).toBe('Revision')
  expect(undone.data.notes[1].body).toBe('See [[Helical curve]].')
})

test('occupied titles stay unique and saving a copy never changes the live note or its connections', () => {
  const current = { ...original, title: 'Twist', body: 'Revision', pinned: true }
  const d = saveNote(makeLibrary(), original, current)
  d.notes.push(
    { ...peer, id: 'owner', title: '  HELIX ' },
    { ...peer, id: 'copy', title: 'Helix (copy)' },
  )
  const first = d.noteHistory![0]
  const restored = restoreVersion(d, first)
  expect(restored.note).toMatchObject({ title: 'Twist', body: original.body, pinned: true })
  const copy = restoreVersion(d, first, true)
  expect(copy.note).toMatchObject({ title: 'Helix (copy 2)', links: ['b'], pinned: false })
  expect(copy.note.id).not.toBe(original.id)
  expect(copy.data.notes.slice(0, -1)).toEqual(d.notes)
  expect(copy.data.noteHistory).toBe(d.noteHistory)
})

test('deletion survives backup with the position, remaining links and only still-unlinked cards', async () => {
  const d = makeLibrary()
  d.notes[0] = { ...original, links: ['a', 'b', 'b', 'gone'], pinned: true }
  d.positions.a = { x: -53, y: 0 }
  d.cards = ['one', 'two', 'three'].map((id) =>
    createCard({ id, noteId: 'a', front: 'Q', back: 'A', flagged: true }, 50),
  )
  const deleted = deleteNote(d, 'a')
  expect(deleted.notes[0].links).toEqual([])
  expect(deleted.positions.a).toBeUndefined()
  expect(deleted.cards.every((c) => !c.noteId)).toBe(true)
  const file = await exportBackup(deleted, async () => {
    throw Error('No book expected')
  })
  const { data } = await parseBackup(file)
  data.cards[1].noteId = 'b'
  data.cards.pop()
  data.notes.push({ ...peer, id: 'other', title: 'Helix', links: [] })
  const archived = data.noteHistory![0]
  const copied = restoreVersion(data, archived, true)
  expect(copied.data.cards[0].noteId).toBeUndefined()
  expect(copied.data.notes[0].links).toEqual([])
  expect(copied.data.positions).toEqual({})
  const restored = restoreVersion(data, archived)
  expect(restored.note).toMatchObject({ id: 'a', title: 'Helix (restored)', links: ['b'], pinned: true })
  expect(restored.data.positions.a).toEqual(d.positions.a)
  expect(restored.data.notes[0]).toEqual(peer)
  expect(restored.data.cards).toEqual([d.cards[0], data.cards[1]])
})

test('restoring an earlier edit after a rename and deletion reconnects the last known relationships', () => {
  const renamed = saveNote(makeLibrary(), original, { ...original, title: 'Twist', pinned: true })
  const deleted = deleteNote(renamed, 'a')
  const restored = restoreVersion(deleted, deleted.noteHistory![1])
  expect(restored.note).toMatchObject({ title: 'Helix', pinned: true })
  expect(restored.data.notes[0]).toEqual(peer)
})

test('history keeps a newest-first window by count and encoded size, always retaining the newest', () => {
  let d = makeLibrary()
  function replaceText(body: string) {
    d = saveNote(d, d.notes[0], { ...d.notes[0], body })
  }
  for (let i = 0; i < 55; i++) replaceText(String(i))
  expect(d.noteHistory).toHaveLength(50)
  expect(d.noteHistory!.at(-1)!.note.body).toBe('4')
  expect(d.noteHistory![0].note.body).toBe('53')
  const text = '漢'.repeat(1024 * 1024)
  replaceText(text)
  replaceText(text + '!')
  replaceText(text + text)
  expect(d.noteHistory).toHaveLength(1)
  expect(d.noteHistory![0].note.body.length).toBe(text.length + 1)
  replaceText('Small again')
  expect(d.noteHistory).toHaveLength(1)
  expect(d.noteHistory![0].note.body.length).toBe(text.length * 2)
  replaceText('Last edit')
  expect(d.noteHistory!.map((v) => v.note.body)).toEqual(['Small again'])
})
