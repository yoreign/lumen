import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import { Context, type Workspace } from '../src/context'
import Flow from '../src/Flow'
import { detachedReflection } from '../src/flowSession'
import { blank } from '../src/seed'
import type { Library } from '../src/types'
import { deleteNote, restoreVersion } from '../src/versions'

function render(data: Library, id = '') {
  const store = { snapshot: () => ({ status: 'saved' }), committed: () => data }
  const value = { data, id, store, now: Date.now() } as Workspace
  return renderToStaticMarkup(createElement(Context.Provider, { value }, createElement(Flow)))
}

const source = {
  id: 'ice',
  title: 'Melting ice',
  body: 'Open water reflects less sunlight.',
  created: 10,
  updated: 10,
  tags: [],
  links: [],
}
const unrelated = { ...source, id: 'tides', title: 'Tides', body: 'Tidal range varies.' }
const flow = {
  noteId: source.id,
  step: 3,
  started: 15,
  title: 'A warmer lake',
  draft: 'Water absorbs more sunlight.',
  first: 'Water warms.',
  link: unrelated.id,
  rationale: 'Both change the shoreline.',
  laterQuestion: 'Why does the ice shrink?',
}

it('a missing archived source never falls back to the first note or a URL selection', async () => {
  const removed = deleteNote({ ...blank(), notes: [unrelated, source] }, source.id)
  const file = await exportBackup({ ...removed, flow }, async () => new Blob())
  const { data } = await parseBackup(file)
  const page = render(data, unrelated.id)
  expect(page).toContain('The starting note is missing')
  expect(page).toContain('Open writing as a new note')
  expect(page).toContain('Note history')
  expect(page).toContain('End session')
  expect(page).not.toContain('Save reflection')
  expect(page).not.toContain(unrelated.body)
  expect(data.flow).toEqual(flow)

  const restored = restoreVersion(data, data.noteHistory![0]).data
  expect(render(restored, unrelated.id)).toContain('Save reflection')
  expect(restored.flow).toEqual(flow)
})

it('offers a separate copy in an empty library and keeps each part of the writing once', () => {
  const page = render({ ...blank(), flow: { ...flow, step: 1 } })
  expect(page).toContain('Open writing as a new note')
  expect(page).not.toContain('Note history')
  expect(page).not.toContain('Check my recall')
  expect(detachedReflection(flow)).toEqual({
    title: flow.title,
    body: flow.draft + '\n\n' + flow.rationale + '\n\nFirst attempt\n' + flow.first,
    question: flow.laterQuestion,
  })
  expect(detachedReflection({ ...flow, first: flow.draft, laterQuestion: '' })).toEqual({
    title: flow.title,
    body: flow.draft + '\n\n' + flow.rationale,
    question: '',
  })
})

it('keeps the fresh picker, saved passages and finished reflections accessible', () => {
  const data = { ...blank(), notes: [unrelated] }
  expect(render(data, 'missing')).toContain('Start session')
  const passage = { bookId: 'book', page: 1, quote: 'A passage saved with its response.' }
  expect(render({ ...data, flow: { ...flow, noteId: undefined, step: 2, passage } })).toContain(
    passage.quote,
  )
  const completed = { ...flow, step: 4, resultId: unrelated.id }
  expect(render({ ...data, flow: completed })).toContain('Open saved reflection')
})
