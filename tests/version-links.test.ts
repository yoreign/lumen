import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import { expect, it } from 'vitest'
import { parseBackup, exportBackup } from '../src/backup'
import { describe, descriptionFor } from '../src/descriptions'
import { indexNotes, wiki } from '../src/links'
import { remarkStudyMath } from '../src/math/markdown'
import { blank } from '../src/seed'
import type { Library, Note } from '../src/types'
import { deleteNote, restoreVersion, saveNote } from '../src/versions'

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
