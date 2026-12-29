import 'fake-indexeddb/auto'
import { it, expect, vi } from 'vitest'
import { seed } from '../src/seed'
import { indexNotes } from '../src/links'
import { openLibrary } from '../src/store'
import type { Board, Library } from '../src/types'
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
  matchesPublication,
  suggestTitle,
} from '../src/studio/model'
import { exportBackup, parseBackup } from '../src/backup'
import { deleteNote } from '../src/versions'
import { gradeCard } from '../src/recall/scheduler'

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

it('reopens the same synthesis after a trial or direct note edit and preserves its reviewed card on revision', () => {
  const { data } = seed()
  const board = { ...getBoard(data)!, draft: 'Practice explaining, then check.' }
  const options = { title: 'My synthesis', question: 'How should I practice?', includeOutline: true }
  const first = publish(data, board, options)
  const saved = getBoard(first.data, board.id)!
  const trial = toggleTrial({ ...toggleTrial(saved), recall: 'A new attempt.' })
  expect(matchesPublication(first.data, trial)).toBe(true)
  expect(matchesPublication(first.data, { ...saved, draft: '  ' + board.draft + '\n' })).toBe(true)
  const { card, log } = gradeCard({ ...first.data.cards.at(-1)!, flagged: true }, 3)
  const direct = { ...first.note, body: 'Revised separately in Notes.', title: 'Renamed in Notes' }
  const edited = {
    ...first.data,
    notes: [...first.data.notes.slice(0, -1), direct],
    cards: [...first.data.cards.slice(0, -1), card],
    logs: [...first.data.logs, log],
  }
  expect(matchesPublication(edited, saved)).toBe(true)
  // Even submitting the original stale form again cannot duplicate its output.
  const same = publish(edited, board, options)
  expect(same.data).toBe(edited)
  expect(same.note).toBe(direct)
  const changed = { ...saved, items: saved.items.slice(1) }
  const second = publish(edited, changed, options)
  expect(second.data.notes).toContain(direct)
  expect(second.note.id).not.toBe(direct.id)
  expect(second.data.cards).toBe(edited.cards)
  expect(second.data.cards.at(-1)).toBe(card)
  expect(second.data.logs).toBe(edited.logs)
  expect(matchesPublication(second.data, getBoard(second.data, board.id)!)).toBe(true)
})

it('recognizes changed questions, sources, comments, ordering and content without dirtying restored inputs', () => {
  const { data } = seed()
  const source = { bookId: 'guide-0', page: 1, quote: '', fraction: 0.15 }
  const board = { ...addPin(getBoard(data)!, { source }, 'challenge'), draft: 'A position matters.' }
  const saved = publish(data, board, { title: board.title, includeOutline: false })
  const b = getBoard(saved.data, board.id)!
  expect(suggestTitle(saved.data, b)).toBe(board.title + ' (2)')
  const shifted = shift(b, b.items[0], 'ArrowDown')
  const moved = shifted.items.find((i) => i.id === b.items[0].id)!
  expect(matchesPublication(saved.data, shift(shifted, moved, 'ArrowUp'))).toBe(true)
  const later = { ...source, fraction: 0.8 }
  expect(hasPin(b, { source: later })).toBe(false)
  const repositioned = { ...b, items: b.items.map((i) => (i.source ? { ...i, source: later } : i)) }
  for (const revision of [
    { ...b, title: 'Why does the position matter?' },
    { ...b, draft: 'Different response.' },
    { ...b, items: b.items.map((i, index) => (index ? i : { ...i, memo: 'A new observation.' })) },
    shifted,
    shift(b, b.items[0], 'ArrowRight'),
    repositioned,
  ])
    expect(matchesPublication(saved.data, revision)).toBe(false)
  const revised = publish(saved.data, repositioned, { title: b.title, includeOutline: false })
  expect(
    revised.data.notes.filter((n) => revised.note.links.includes(n.id)).map((n) => n.source),
  ).toContainEqual(later)
  const changed = {
    ...saved.data,
    notes: saved.data.notes.map((n) => (n.id === 'idea-0' ? { ...n, body: 'A changed source.' } : n)),
  }
  expect(matchesPublication(changed, b)).toBe(false)
  expect(matchesPublication(deleteNote(saved.data, 'idea-0'), b)).toBe(false)
})

it('round-trips publication state, accepts legacy boards and retains the draft after note deletion', async () => {
  const { data, files } = seed()
  const board = { ...getBoard(data)!, draft: 'A concise answer.' }
  const options = { title: 'Example synthesis', question: board.title, includeOutline: false }
  const first = publish(data, board, options)
  async function roundTrip(input: Library) {
    return (await parseBackup(await exportBackup(input, async (id) => files[id]))).data
  }
  const restored = await roundTrip(first.data)
  const b = getBoard(restored, board.id)!
  expect(b.publication?.includeOutline).toBe(false)
  expect(matchesPublication(restored, b)).toBe(true)
  const legacy = await roundTrip(putBoard(restored, { ...b, publication: undefined }))
  expect(getBoard(legacy, board.id)).toMatchObject({ resultId: first.note.id, draft: board.draft })
  expect(getBoard(legacy, board.id)?.publication).toBeUndefined()
  const deleted = deleteNote(restored, first.note.id)
  const still = getBoard(deleted, board.id)!
  expect(still.draft).toBe(board.draft)
  const recovered = publish(deleted, still, options)
  expect(recovered.note.id).not.toBe(first.note.id)
  expect(recovered.note.body).toBe(board.draft)
  expect(recovered.data.cards).toBe(deleted.cards)
})
