import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import { expect, it } from 'vitest'
import { parseBackup, exportBackup } from '../src/backup'
import { describe, descriptionFor } from '../src/descriptions'
import { indexNotes, related, wiki, wikiOrText } from '../src/links'
import { remarkStudyMath } from '../src/math/markdown'
import { blank } from '../src/seed'
import type { Library, Note } from '../src/types'
import {
  changesReferences,
  deleteNote,
  deletionFor,
  restoreVersion,
  saveNote,
  sameContent,
} from '../src/versions'

function note(id: string, title: string, body = ''): Note {
  return { id, title, body, created: 1, updated: 1, links: [], tags: [] }
}
function change(d: Library, id: string, patch: Partial<Note>) {
  const old = d.notes.find((n) => n.id === id)!
  return saveNote(d, old, { ...old, ...patch })
}
const caption = { label: 'depends on', reason: 'Each step requires a prior result.' }
function example(body: string) {
  const notes = [note('a', 'Result', body), note('b', 'Step'), note('c', 'Other')]
  return describe({ ...blank(), notes }, 'a', 'b', caption)
}
async function roundTrip(d: Library) {
  return (await parseBackup(await exportBackup(d, async () => new Blob()))).data
}

it('renaming the other note in a legacy pair never takes a wiki link from its owner', async () => {
  const data = await roundTrip({
    ...blank(),
    notes: [note('a', 'Colour'), note('b', 'COLOUR'), note('c', 'Index', 'See [[ Colour ]].')],
  })
  const moved = change(data, 'a', { title: 'Dye' })
  expect(moved.notes[2].body).toBe('See [[ Colour ]].')
  expect(related(moved.notes[2], moved.notes)).toEqual([moved.notes[1]])
  expect(indexNotes(moved.notes).incoming.get('a')).toEqual([])
  const followed = change(data, 'b', { title: 'Hue' })
  expect(followed.notes[2].body).toBe('See [[Hue]].')
  expect(indexNotes(followed.notes).outgoing.get('c')).toEqual([followed.notes[1]])
})

it('keeps the recorded destination when the original title now resolves to a different ID', async () => {
  const edited = change(example('See [[Step]].'), 'a', { body: 'Revised.' })
  const data = await roundTrip({ ...edited, notes: [...edited.notes, note('other', 'STEP')] })
  const result = restoreVersion(data, data.noteHistory![0])
  expect(result.note.links).toEqual(['b'])
  expect(result.note.body.match(wiki)).toBeNull()
  expect(descriptionFor(result.data.notes, 'a', 'b')?.info).toMatchObject(caption)
  expect(indexNotes(result.data.notes).incoming.get('other')).toEqual([])
  expect((await roundTrip(result.data)).notes).toEqual(result.data.notes)
})

it('makes a prior destination recoverable when the current text is identical', () => {
  const body = 'See [[Step]].'
  let d = { ...blank(), notes: [note('a', 'Glossary', body), note('b', 'Step')] }
  d = change(d, 'a', { body: 'A newer text.' })
  const earlier = d.noteHistory![0]
  d = change(d, 'a', { body })
  expect(changesReferences(d.notes, earlier)).toBe(false)
  d = deleteNote(d, 'b')
  expect(changesReferences(d.notes, earlier)).toBe(false)
  const deleted = d.noteHistory![0]
  d = saveNote(d, undefined, note('replacement', 'Step'))
  expect(changesReferences(d.notes, earlier)).toBe(true)
  d = restoreVersion(d, deleted).data
  expect(sameContent(d.notes[0], earlier.note)).toBe(true)
  expect(changesReferences(d.notes, earlier)).toBe(true)
  const result = restoreVersion(d, earlier)
  expect(result.note.body).toBe('See [[Step (restored)]].')
  expect(
    indexNotes(result.data.notes)
      .outgoing.get('a')
      ?.map((n) => n.id),
  ).toEqual(['b'])
})

it('uses a manual link when a legacy title contains another wiki reference', () => {
  const d = change(example('See [[Step]].'), 'a', { body: 'Revised.' })
  const earlier = d.noteHistory![0]
  const unsafe = 'Reading [[Other]]'
  const edited = change(d, 'b', { title: unsafe })
  const result = restoreVersion(edited, earlier)
  expect(result.note.body.match(wiki)).toBeNull()
  expect(result.note.links).toEqual(['b'])
  expect(wikiOrText(unsafe, result.data.notes).match(wiki)).toBeNull()
  expect(indexNotes(result.data.notes).incoming.get('c')).toEqual([])
  const directly = change(example('See [[Step]].'), 'b', { title: unsafe })
  expect(directly.notes[0].links).toEqual(['b'])
  expect(directly.notes[0].body.match(wiki)).toBeNull()
  expect(
    indexNotes(directly.notes)
      .outgoing.get('a')
      ?.map((n) => n.id),
  ).toEqual(['b'])
})

it('checks the name used at deletion even when an earlier name is free', () => {
  const changed = change(example('See [[Step]].'), 'b', { title: 'Chroma' })
  const selected = changed.noteHistory![0]
  const deleted = deleteNote(changed, 'b')
  expect(deletionFor(deleted, selected)?.note.title).toBe('Chroma')
  const free = restoreVersion(deleted, selected)
  expect(free.note.title).toBe('Step')
  expect(free.data.notes[0].body).toBe('See [[Step]].')
  const reused = saveNote(deleted, undefined, note('new', 'CHROMA'))
  const recovered = restoreVersion(reused, selected)
  expect(recovered.note.title).toBe('Step')
  expect(recovered.data.notes[0].body).toBe('See [[Chroma]].')
  expect(
    indexNotes(recovered.data.notes)
      .outgoing.get('a')
      ?.map((n) => n.id),
  ).toEqual(['new'])
})

it('restores wiki-only links by identity across renames, title reuse, backup, copying and undo', async () => {
  const original = '[[Step]], [[ STEP ]], [[Other]] and [[Future]].'
  let d = change(example(original), 'a', { body: 'Revision' })
  d = change(d, 'b', { title: 'First step' })
  d = change(d, 'c', { title: 'Step' }) // The original name now points to a different note.
  d = saveNote(d, undefined, note('future', 'Future'))
  d = await roundTrip(d)
  const version = d.noteHistory!.find((v) => v.note.id === 'a')!
  expect(version.wikiTargets).toEqual([
    ['step', 'b'],
    ['other', 'c'],
  ])
  for (const copy of [true, false]) {
    const { data, note: restored } = restoreVersion(d, version, copy)
    expect(restored.body).toBe('[[First step]], [[First step]], [[Step]] and [[Future]].')
    expect(restored.links).toEqual([])
    expect(
      indexNotes(data.notes)
        .outgoing.get(restored.id)
        ?.map((n) => n.id),
    ).toEqual(['b', 'c', 'future'])
    expect(descriptionFor(data.notes, restored.id, 'b')?.info).toMatchObject(caption)
    expect(descriptionFor(data.notes, restored.id, 'c')).toBeUndefined()
    expect(version.note.body).toBe(original)
    if (copy) expect(data.notes[0].body).toBe('Revision')
    else expect(restoreVersion(data, data.noteHistory![0]).note.body).toBe('Revision')
  }
})

it('recovers a deleted note’s outgoing link without taking backlinks from its namesake', () => {
  let d = change(example('[[Step]]'), 'c', { body: 'See [[Result]].' })
  d = describe(d, 'c', 'a', { label: 'supports' })
  d = deleteNote(d, 'a')
  d = change(d, 'b', { title: 'Prerequisite' })
  d = saveNote(d, undefined, note('replacement', 'Result'))
  const version = d.noteHistory!.find((v) => v.kind === 'delete')!
  const { data, note: restored } = restoreVersion(d, version)
  expect(restored).toMatchObject({ title: 'Result (restored)', body: '[[Prerequisite]]', links: [] })
  expect(descriptionFor(data.notes, 'a', 'b')?.info).toMatchObject(caption)
  expect(
    indexNotes(data.notes)
      .outgoing.get('c')
      ?.map((n) => n.id),
  ).toEqual(['replacement'])
  expect(descriptionFor(data.notes, 'c', 'replacement')).toBeUndefined()
})

it('keeps a missing target legible without relinking its replacement or reviving a stale label', () => {
  let d = change(example('See [[Step]].'), 'a', { title: 'Conclusion' })
  const earlier = d.noteHistory![0]
  d = deleteNote(deleteNote(d, 'a'), 'b')
  const unresolved = restoreVersion(d, earlier)
  expect(unresolved.note.body).toBe('See [[Step]].')
  expect(unresolved.data.notes.find((n) => n.id === 'a')?.descriptions).toEqual([])
  d = saveNote(d, undefined, note('new', 'STEP'))
  const { data, note: restored } = restoreVersion(d, earlier)
  const preview = createElement(Markdown, {
    children: restored.body,
    remarkPlugins: [gfm, remarkStudyMath],
  })
  expect(renderToStaticMarkup(preview)).toBe('<p>See [[Step]].</p>')
  expect([...restored.body.matchAll(wiki)]).toEqual([])
  expect(indexNotes(data.notes).outgoing.get('a')).toEqual([])
  expect(restored.descriptions).toEqual([])
  expect(data.notes.find((n) => n.id === 'a')).toEqual(restored)
})

it('keeps ordinary name resolution for older backups with no wiki target metadata', async () => {
  const d = change(example('[[Step]]'), 'a', { body: 'Revision' })
  const history = d.noteHistory!.map((v) => ({ ...v, wikiTargets: undefined }))
  const legacy = await roundTrip({ ...d, noteHistory: history })
  const { data, note: restored } = restoreVersion(legacy, legacy.noteHistory![0])
  expect(restored.body).toBe('[[Step]]')
  expect(descriptionFor(data.notes, 'a', 'b')?.info).toMatchObject(caption)
})
