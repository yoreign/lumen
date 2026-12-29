import 'fake-indexeddb/auto'
import { it, expect, vi } from 'vitest'
import { seed } from '../src/seed'
import { indexNotes } from '../src/links'
import { openLibrary } from '../src/store'
import type { Board } from '../src/types'
import {
  addPin,
  arrange,
  shift,
  newBoard,
  getBoard,
  publish,
  toggleTrial,
  putBoard,
  hasPin,
} from '../src/studio/model'
import { exportBackup, parseBackup } from '../src/backup'

it('moves evidence across lanes and orders it without mutating the original', () => {
  const { data } = seed()
  const board = getBoard(data)!
  expect(board.items[0].lane).toBe('support')
  const moved = arrange(board, 'pin-2', 'challenge', 'pin-3')
  expect(moved.items.filter((i) => i.lane === 'challenge').map((i) => i.id)).toEqual([
    'pin-2',
    'pin-3',
    'pin-4',
  ])
  const current = moved.items.find((i) => i.id === 'pin-2')!
  const down = shift(moved, current, 'ArrowDown')
  expect(down.items.filter((i) => i.lane === 'challenge').map((i) => i.id)).toEqual([
    'pin-3',
    'pin-2',
    'pin-4',
  ])
  const right = shift(moved, current, 'ArrowRight')
  expect(right.items.at(-1)).toMatchObject({ id: 'pin-2', lane: 'question' })
  expect(board.items[1].lane).toBe('support')
  expect(shift(board, board.items[0], 'ArrowLeft')).toBe(board)
  expect(arrange(moved, 'pin-2', 'challenge', 'pin-2')).toBe(moved)
  expect(addPin(board, { noteId: 'idea-0' }, 'support')).toBe(board)
})
it('keeps an assisted draft separate from blank trials, resumes a trial and retains the first comparison', async () => {
  const { data, files } = seed()
  const before = { ...getBoard(data)!, draft: 'My assisted synthesis' }
  const writing = { ...toggleTrial(before), recall: 'My first answer' }
  expect(writing).toMatchObject({ hidden: true, draft: before.draft })
  const stored = putBoard(data, writing)
  const bundle = await exportBackup(stored, async (id) => files[id])
  expect(await bundle.slice(0, 8).text()).toBe('LUMEN-3\n')
  const recovered = getBoard((await parseBackup(bundle)).data)!
  expect(recovered).toEqual(getBoard(stored))
  const after = toggleTrial(recovered)
  expect(after).toMatchObject({
    hidden: false,
    draft: before.draft,
    first: 'My first answer',
    last: 'My first answer',
  })
  const second = toggleTrial(after)
  expect(second.recall).toBe('')
  expect(toggleTrial({ ...second, recall: 'A second response' })).toMatchObject({
    draft: before.draft,
    first: 'My first answer',
    last: 'A second response',
  })
  expect(toggleTrial({ ...writing, draft: '' }).draft).toBe('My first answer')
})
it('publishes distinct references, skips vanished notes and preserves the full response on the card', () => {
  const { data } = seed()
  const source = { bookId: 'guide-1', page: 4, quote: 'Ice changes a lake.' }
  const b = addPin(newBoard('What changes?'), { source }, 'support', 'A source memo')
  expect(hasPin(b, { source })).toBe(true)
  expect(addPin(b, { source }, 'question')).toBe(b)
  const board = {
    ...addPin(
      addPin(b, { noteId: 'idea-0' }, 'question'),
      { noteId: 'deleted' },
      'challenge',
      'orphan memo',
    ),
    draft: 'The reflectance shifts.',
  }
  const result = publish(data, board, {
    title: 'Retrieval practice',
    question: 'Why?',
    includeOutline: true,
  })
  expect(result.note.title).toBe('Retrieval practice (2)')
  expect(result.note.body).toContain('### Supports\n\n- [[Ice changes a lake.]] — A source memo')
  expect(result.note.body).not.toContain('orphan memo')
  expect(result.note.links).toEqual([])
  expect(
    indexNotes(result.data.notes)
      .outgoing.get(result.note.id)
      ?.map((n) => n.title),
  ).toEqual(['Ice changes a lake.', 'Retrieval practice'])
  expect(result.data.notes.at(-2)).toMatchObject({ source, body: 'A source memo' })
  expect(result.data.cards.at(-1)).toMatchObject({
    front: 'Why?',
    back: board.draft,
    noteId: result.note.id,
    deck: 'Synthesis',
  })
  expect(getBoard(result.data, board.id)?.resultId).toBe(result.note.id)
  const again = publish(result.data, board, { title: 'Another version', includeOutline: false })
  expect(again.data.notes.length).toBe(result.data.notes.length + 1)
  expect(again.note.links).toHaveLength(2)
  expect(again.note.body).toBe(board.draft)
  expect(again.data.cards).toHaveLength(result.data.cards.length)
})
it('excludes memos on request and safely shortens unspaced Unicode titles', () => {
  const { data } = seed()
  const source = { bookId: 'guide-0', page: 1, quote: '漢'.repeat(75) + '🌀自然科学の本' }
  const board = {
    ...addPin(newBoard('Example'), { source }, 'support', 'personal comment'),
    draft: 'Mental models',
  }
  const result = publish(data, board, { title: '[[Example]]', includeOutline: false })
  const ref = result.data.notes.at(-2)!
  expect(ref.title).toBe('漢'.repeat(75) + '…')
  expect(() => encodeURIComponent(ref.title)).not.toThrow()
  expect(ref.body).toBe('')
  expect(ref.source).toEqual(source)
  expect(result.note.links).toEqual([ref.id])
  expect(result.note.title).toBe('Example')
  expect(() => publish(data, { ...board, draft: ' ' }, { title: 'Test', includeOutline: true })).toThrow(
    /response/,
  )
})
it('writes only one changed board at a time and reloads a large library with its active draft', async () => {
  const app = await openLibrary()
  const starter = getBoard(app.snapshot().data)!
  const boards: Board[] = Array.from({ length: 300 }, (_, i) => ({
    ...starter,
    id: 'board-' + i,
    draft: 'A'.repeat(4400),
    title: 'Board ' + i,
  }))
  app.write((d) => ({ ...d, boards }))
  await expect.poll(() => app.snapshot().status).toBe('saved')
  const spy = vi.spyOn(IDBObjectStore.prototype, 'put')
  try {
    app.write((d) => putBoard(d, { ...boards[275], draft: 'A local change' }))
    await expect.poll(() => app.snapshot().status).toBe('saved')
    const patches = spy.mock.calls.filter(([, key]) => Array.isArray(key))
    expect(patches).toHaveLength(1)
    expect(patches[0][1]).toEqual(['boards', 275])
    expect(patches[0][0]).toHaveLength(1)
  } finally {
    spy.mockRestore()
  }
  app.close()
  const reopened = await openLibrary()
  expect(reopened.snapshot().data.boards).toHaveLength(300)
  expect(reopened.snapshot().data.boards?.[275].draft).toBe('A local change')
  reopened.close()
})
