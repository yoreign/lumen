import { expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { seed } from '../src/seed'
import { setNoteLink, saveNote, deleteNote, restoreVersion } from '../src/versions'
import { graph, indexNotes } from '../src/links'
import { describe, descriptionFor } from '../src/descriptions'
import { notesArchive } from '../src/markdown'
import { exportBackup, parseBackup } from '../src/backup'

it('keeps a scheduled connection when saving its explanation again, even after moving decks', () => {
  const { data } = seed()
  const item = { label: 'can explain', reason: 'Use specific examples.' }
  const question = 'How could these ideas fit together?'
  const first = describe(data, 'idea-0', 'idea-12', item, question, true)
  const last = first.cards.at(-1)!
  expect(last.front).toBe(question)
  const prior = {
    ...first,
    cards: first.cards.map((c) => (c === last ? { ...c, due: 1234567890, deck: 'Personal' } : c)),
  }
  const saved = describe(prior, 'idea-0', 'idea-12', item, question)
  expect(saved.cards).toBe(prior.cards)
  expect(saved.cards.at(-1)).toMatchObject({ id: last.id, due: 1234567890, deck: 'Personal' })
  expect(saved.noteHistory).toHaveLength(1)
  expect(describe(saved, 'idea-12', 'idea-0', item, question, true)).toBe(saved)
  expect(describe(saved, 'idea-0', 'idea-12', { label: 'other' }, question, true)).toBe(saved)
})

it('reads and edits an explanation in both directions without creating extra links', () => {
  const { data } = seed()
  const left = 'idea-0',
    right = 'idea-1'
  const before = graph(data.notes)
  const text = 'Timing changes the effort needed to answer.'
  const item = { label: 'is spaced by', reason: text }
  const copy = describe(data, left, right, item, 'When should practice occur?')
  expect(graph(copy.notes)).toEqual(before)
  expect(descriptionFor(copy.notes, right, left)).toEqual({
    reverse: true,
    info: { ...item, to: right },
  })
  expect(copy.cards.at(-1)).toMatchObject({
    deck: 'Connections',
    noteId: left,
    front: 'When should practice occur?',
    back: 'Retrieval practice is spaced by The spacing effect\n\n' + text,
  })
  expect(copy.noteHistory?.[0].note).toEqual(data.notes[0])
  const reverse = describe(copy, right, left, { label: 'can reinforce' })
  expect(descriptionFor(reverse.notes, right, left)?.info.label).toBe('can reinforce')
  expect(descriptionFor(reverse.notes, left, right)?.info.label).toBe('is spaced by')
  expect(describe(reverse, right, left, { label: 'can reinforce' })).toBe(reverse)
  const cleared = describe(copy, left, right)
  expect(descriptionFor(cleared.notes, left, right)).toBeUndefined()
  expect(graph(cleared.notes)).toEqual(before)
  expect(cleared.cards).toHaveLength(data.cards.length + 1)
  expect(describe(cleared, left, 'idea-12', { label: 'unlinked' })).toBe(cleared)
})
it('can make and clear labels for wiki-only links, without converting them into explicit links', () => {
  const { data } = seed()
  const [left] = data.notes
  const right = data.notes[12]
  const d = saveNote(data, left, { ...left, body: left.body + ' See [[' + right.title + ']].' })
  const described = describe(d, left.id, right.id, { label: 'helps structure' })
  expect(described.notes[0].links).not.toContain(right.id)
  const rename = saveNote(described, right, { ...right, title: 'Several smaller units' })
  expect(descriptionFor(rename.notes, left.id, right.id)?.info.label).toBe('helps structure')
  const current = rename.notes[0]
  const remove = saveNote(rename, current, { ...current, body: left.body })
  expect(remove.notes[0].descriptions?.some((x) => x.to === right.id)).toBe(false)
  const restored = restoreVersion(remove, remove.noteHistory![0]).data
  expect(descriptionFor(restored.notes, left.id, right.id)?.info.label).toBe('helps structure')
})
it('carries incoming descriptions across target deletion, backup and restoration', async () => {
  const { data, files } = seed()
  const gone = deleteNote(data, 'idea-1')
  expect(gone.notes[0].descriptions?.some((x) => x.to === 'idea-1')).toBe(false)
  const bundle = await exportBackup(gone, async (id) => files[id])
  const copy = (await parseBackup(bundle)).data
  const recovered = restoreVersion(copy, copy.noteHistory![0]).data
  expect(descriptionFor(recovered.notes, 'idea-0', 'idea-1')?.info.label).toBe('pairs with')
  expect(
    indexNotes(recovered.notes)
      .incoming.get('idea-1')
      ?.map((n) => n.id),
  ).toContain('idea-0')
  const unlinked = setNoteLink(recovered, 'idea-0', 'idea-1', false)
  expect(descriptionFor(unlinked.notes, 'idea-0', 'idea-1')).toBeUndefined()
  expect(descriptionFor(unlinked.notes, 'idea-0', 'idea-3')?.info.label).toBe('can expose')
})
it('exports human-readable connections in Markdown with the current titles', async () => {
  const { data } = seed()
  const renamed = saveNote(data, data.notes[1], { ...data.notes[1], title: 'Practice: over time' })
  const zipped = unzipSync(new Uint8Array(await notesArchive(renamed).arrayBuffer()))
  const note = strFromU8(zipped['Notes/Retrieval practice.md'])
  expect(note).toContain('## Why these notes connect')
  expect(note).toContain('pairs with [[Practice- over time]] — Retrieval is the action.')
})
