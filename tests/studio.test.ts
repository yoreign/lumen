import 'fake-indexeddb/auto'
import { it, expect, vi } from 'vitest'
import { blank, seed } from '../src/seed'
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
  passagesWithoutNotes,
  publicationState,
  suggestTitle,
  unavailableNotes,
} from '../src/studio/model'
import { exportBackup, parseBackup } from '../src/backup'
import { deleteNote, restoreVersion, saveNote, setNoteLink } from '../src/versions'
import { gradeCard } from '../src/recall/fsrs'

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
  const saved = getBoard(result.data, board.id)!
  expect(matchesPublication(result.data, saved)).toBe(true)
  for (const submission of [saved, board])
    expect(publish(result.data, submission, { title: saved.title, includeOutline: true }).data).toBe(
      result.data,
    )
  const again = publish(result.data, saved, { title: 'Another version', includeOutline: false })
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
  expect(ref.source).toEqual({ ...source, entryId: ref.id })
  const saved = getBoard(result.data, board.id)!
  expect(saved.items[0].source).toEqual(ref.source)
  expect(result.note.sources).toEqual([ref.source])
  expect(matchesPublication(result.data, saved)).toBe(true)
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
  const direct = {
    ...first.note,
    body: 'Revised separately in Notes.\n\n' + first.note.body,
    title: 'Renamed in Notes',
  }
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
  ).toContainEqual(expect.objectContaining(later))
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

const river = { bookId: 'book', page: 1, quote: 'River banks', start: 1, end: 12 }
function crossing(includeOutline: boolean) {
  const board = addPin(
    { ...newBoard('How do we cross?'), draft: 'Build a bridge.' },
    { source: river },
    'support',
  )
  const options = { title: 'Crossing', includeOutline, question: board.title }
  const { data: published, note } = publish(putBoard(blank(), board), board, options)
  // Legacy boards could only address an occurrence by its book and span.
  const saved = { ...getBoard(published, board.id)!, items: board.items }
  const data = putBoard(published, saved)
  const [original] = indexNotes(data.notes).outgoing.get(note.id)!
  return { data, note, original, saved, options }
}

it('retains a legacy quote-only stamp and avoids a second publication for blank comments', () => {
  const { data, original, saved, options } = crossing(false)
  // Captured before reader pins included their live reference comments.
  expect(saved.publication?.material).toBe('2q-1r8re7e-120skwy')
  const whitespace = saveNote(data, original, { ...original, body: '  \n' })
  for (const library of [data, whitespace]) {
    expect(matchesPublication(library, saved)).toBe(true)
    expect(publish(library, saved, options).data).toBe(library)
  }
})

it('tracks added, edited and removed reader comments while keeping earlier syntheses intact', () => {
  const { data, note, original, saved, options } = crossing(false)
  const bound: Board = { ...saved, items: [{ ...saved.items[0], source: original.source }] }
  let library: Library = putBoard(data, bound)
  let item = original
  let board = bound
  for (const body of ['A low crossing.', 'A wide crossing.', '']) {
    const next = { ...item, body }
    library = saveNote(library, item, next)
    item = next
    expect(publicationState(library, board).status).toBe('changed')
    const revised = publish(library, board, options)
    expect(revised.note.id).not.toBe(board.resultId)
    expect(revised.data.notes).toContain(note)
    expect(revised.data.cards).toBe(data.cards)
    library = revised.data
    board = getBoard(library, board.id)!
    expect(matchesPublication(library, board)).toBe(true)
    expect(publish(library, board, options).data).toBe(library)
  }
  expect(board.publication?.material).toBe(saved.publication?.material)
})

it.each([true, false])(
  'checks the exact linked occurrence and preserves independent edits and grades (outline %s)',
  (outline) => {
    const { data, note, original, saved, options } = crossing(outline)
    const { card, log } = gradeCard(data.cards[0], 3)
    const direct = { ...note, body: note.body + '\n\nAn edit in Notes.' }
    const edited = saveNote({ ...data, cards: [card], logs: [log] }, note, direct)
    expect(matchesPublication(edited, saved)).toBe(true)
    const repair = { ...options, repairOf: note.id }
    expect(publish(edited, saved, repair).data).toBe(edited)
    const renamed = saveNote(edited, original, { ...original, title: 'Banks of the river' })
    expect(matchesPublication(renamed, saved)).toBe(true)
    const other = { ...river, start: 101, end: 112 }
    for (const source of [undefined, other]) {
      const detached = saveNote(edited, original, { ...original, source })
      expect(publicationState(detached, saved)).toEqual({
        status: 'broken',
        noteGaps: new Set(),
        passageGaps: new Set([saved.items[0].id]),
      })
      expect(matchesPublication(detached, saved)).toBe(false)
      // A stale ordinary submission cannot trigger a repair.
      expect(publish(detached, saved, options).data).toBe(detached)
      const trial = putBoard(detached, toggleTrial(saved))
      expect(publish(trial, saved, repair).data).toBe(trial)
      const revised = putBoard(detached, { ...saved, draft: 'Use a ferry.' })
      expect(publish(revised, saved, repair).data).toBe(revised)
      const fixed = publish(detached, saved, repair)
      expect(fixed.note.id).not.toBe(note.id)
      expect(fixed.data.notes).toContain(direct)
      expect(fixed.data.cards).toBe(detached.cards)
      expect(fixed.data.logs).toBe(detached.logs)
      expect(indexNotes(fixed.data.notes).outgoing.get(fixed.note.id)).toMatchObject([{ source: river }])
      expect(matchesPublication(fixed.data, getBoard(fixed.data, saved.id)!)).toBe(true)
      expect(publish(fixed.data, saved, repair).data).toBe(fixed.data)
      // The first repair dialog cannot act on a different version, even if it breaks too.
      const brokenAgain = deleteNote(fixed.data, fixed.data.notes.at(-2)!.id)
      expect(publish(brokenAgain, saved, repair).data).toBe(brokenAgain)
    }
  },
)

it.each([true, false])(
  'distinguishes title reuse from a restored citation and rechecks before creating a version (outline %s)',
  (outline) => {
    const { data, note, original, saved, options } = crossing(outline)
    const repair = { ...options, repairOf: note.id }
    // Linked reference entries now require manual resolution. Exercise
    // restoration with a legacy main note carrying this passage instead.
    expect(deleteNote(data, original.id)).toBe(data)
    const legacy = {
      ...data,
      notes: data.notes.map((n) =>
        n.id === original.id ? { ...n, role: 'main' as const, source: river } : n,
      ),
    }
    const deleted = deleteNote(legacy, original.id)
    expect(matchesPublication(deleted, saved)).toBe(false)
    const recreated = publish(deleted, saved, {
      ...repair,
      question: undefined,
      includeOutline: !outline,
    })
    expect(getBoard(recreated.data, saved.id)?.publication?.includeOutline).toBe(!outline)
    expect(indexNotes(recreated.data.notes).outgoing.get(recreated.note.id)).toMatchObject([
      { source: river },
    ])
    expect(recreated.data.cards).toBe(deleted.cards)
    const unrelated = { ...original, id: 'other', source: undefined, body: 'Financial institutions.' }
    const reused = saveNote(deleted, undefined, unrelated)
    expect(matchesPublication(reused, saved)).toBe(false)
    const restored = restoreVersion(reused, deleted.noteHistory![0]).data
    expect(passagesWithoutNotes(saved, restored.notes).size).toBe(0)
    // Explicit links are restored by ID. A wiki link still resolves to the new owner of its title.
    expect(matchesPublication(restored, saved)).toBe(!outline)
    const fixed = publish(restored, saved, repair)
    if (!outline) expect(fixed.data).toBe(restored)
    else {
      expect(fixed.data.notes).toHaveLength(restored.notes.length + 1)
      expect(indexNotes(fixed.data.notes).outgoing.get(note.id)).toEqual([unrelated])
    }
    expect(indexNotes(fixed.data.notes).outgoing.get(fixed.note.id)).toMatchObject([
      { id: original.id, source: river },
    ])
    const reconnected = restoreVersion(deleted, deleted.noteHistory![0]).data
    expect(matchesPublication(reconnected, saved)).toBe(true)
    expect(publish(reconnected, saved, { ...repair, includeOutline: !outline }).data).toBe(reconnected)
  },
)

it.each([true, false])(
  'flags only the lost passage and reuses a preexisting source note after a direct unlink (outline %s)',
  (outline) => {
    const { original, saved, options } = crossing(outline)
    const other = { ...river, start: 101, end: 112 }
    const board = addPin(
      { ...saved, publication: undefined, resultId: undefined },
      { source: other },
      'challenge',
    )
    const first = publish({ ...blank(), notes: [original] }, board, options)
    const b = getBoard(first.data, board.id)!
    const direct = {
      ...first.note,
      body: first.note.body.replace('[[River banks]]', 'Edited in Notes'),
      links: first.note.links.filter((id) => id !== original.id),
    }
    const edited = saveNote(first.data, first.note, direct)
    expect(publicationState(edited, b)).toEqual({
      status: 'broken',
      noteGaps: new Set(),
      passageGaps: new Set([b.items[0].id]),
    })
    expect(passagesWithoutNotes(b, edited.notes).size).toBe(0)
    const fixed = publish(edited, b, { ...options, repairOf: first.note.id })
    expect(fixed.data.notes).toHaveLength(edited.notes.length + 1)
    expect(fixed.data.notes).toContain(direct)
    expect(indexNotes(fixed.data.notes).outgoing.get(fixed.note.id)).toMatchObject([
      { id: original.id, source: river },
      { source: other },
    ])
  },
)

it('keeps repeated titles distinct and links an ambiguous imported title by ID', () => {
  const { original, saved, options } = crossing(true)
  const duplicate = { ...original, id: 'duplicate', title: 'RIVER BANKS', source: undefined }
  const another = { ...duplicate, id: 'another', title: 'River banks (2)' }
  const board = addPin(
    addPin(
      { ...saved, publication: undefined, resultId: undefined },
      { source: { ...river, page: 2 } },
      'support',
    ),
    { source: { ...river, page: 3 } },
    'support',
  )
  const first = publish({ ...blank(), notes: [original, duplicate, another] }, board, options)
  expect(first.note.links).toEqual([original.id])
  expect(indexNotes(first.data.notes).outgoing.get(first.note.id)).toMatchObject([
    { id: original.id },
    { title: 'River banks (3)', source: { page: 2 } },
    { title: 'River banks (4)', source: { page: 3 } },
  ])
  expect(matchesPublication(first.data, getBoard(first.data, board.id)!)).toBe(true)
})

const colour = {
  id: 'colour',
  title: 'Colour',
  body: 'Light and perception.',
  tags: [],
  links: [],
  created: 1,
  updated: 1,
}
function colourBoard() {
  return addPin(
    { ...newBoard('What changes our perception?'), draft: 'Compare the light.' },
    { noteId: colour.id },
    'support',
  )
}

it.each([true, false])(
  'checks the restored destination even when an older version matches the original stamp (outline %s)',
  (includeOutline) => {
    const options = { title: 'Perception', question: 'What should we compare?', includeOutline }
    const first = publish({ ...blank(), notes: [colour] }, colourBoard(), options)
    const board = getBoard(first.data)!
    const repair = { ...options, repairOf: first.note.id }
    const renamed = saveNote(first.data, colour, { ...colour, title: 'Chroma' })
    const earlier = renamed.noteHistory![0]
    const deleted = deleteNote(renamed, colour.id)
    expect(publicationState(deleted, board).status).toBe('changed')
    expect(publish(deleted, board, repair).data).toBe(deleted)
    const other = { ...colour, id: 'other', title: 'Chroma', body: 'A musical scale.' }
    const restored = restoreVersion(saveNote(deleted, undefined, other), earlier).data
    const index = indexNotes(restored.notes)
    const original = index.byId.get(first.note.id)!
    expect(index.outgoing.get(original.id)?.map((note) => note.id)).toEqual([
      includeOutline ? other.id : colour.id,
    ])
    const fixed = publish(restored, board, repair)
    if (!includeOutline) {
      expect(matchesPublication(restored, board)).toBe(true)
      expect(fixed.data).toBe(restored)
      return
    }
    expect(publicationState(restored, board)).toMatchObject({
      status: 'broken',
      noteGaps: new Set([board.items[0].id]),
    })
    expect(publish(restored, board, options).data).toBe(restored)
    expect(fixed.data.notes).toContain(original)
    expect(original.body).toContain('[[Chroma]]')
    expect(indexNotes(fixed.data.notes).outgoing.get(fixed.note.id)).toMatchObject([{ id: colour.id }])
    expect(matchesPublication(fixed.data, getBoard(fixed.data)!)).toBe(true)
    expect(fixed.data.cards).toBe(restored.cards)
    expect(publish(fixed.data, board, repair).data).toBe(fixed.data)
  },
)

it.each([true, false])(
  'respects direct edits and repairs only missing destinations when two pins share a title (outline %s)',
  (includeOutline) => {
    const other = { ...colour, id: 'other', title: 'COLOUR' }
    const board = addPin(colourBoard(), { noteId: other.id }, 'challenge')
    const options = { title: 'Perception', includeOutline }
    const first = publish({ ...blank(), notes: [colour, other] }, board, options)
    const saved = getBoard(first.data)!
    expect(first.note.links).toEqual([colour.id, other.id])
    expect(first.note.body).not.toContain('[[')
    // An older outline can mention both titles but reach only their current owner.
    const direct = {
      ...first.note,
      body: 'Edited in Notes.' + (includeOutline ? ' [[Colour]] and [[COLOUR]]' : ''),
      links: includeOutline ? [] : [other.id],
    }
    const edited = saveNote(first.data, first.note, direct)
    expect(indexNotes(edited.notes).outgoing.get(direct.id)).toEqual([other])
    expect(publicationState(edited, saved)).toEqual({
      status: 'broken',
      noteGaps: new Set([saved.items[0].id]),
      passageGaps: new Set(),
    })
    expect(publicationState(edited, { ...saved, publication: undefined }).status).toBe('changed')
    expect(publish(edited, saved, options).data).toBe(edited)
    expect(publish(edited, saved, { ...options, includeOutline: !includeOutline }).data).toBe(edited)
    const repair = { ...options, repairOf: direct.id }
    const linked = setNoteLink(edited, direct.id, colour.id)
    expect(matchesPublication(linked, saved)).toBe(true)
    expect(publish(linked, saved, repair).data).toBe(linked)
    const fixed = publish(edited, saved, repair)
    expect(fixed.data.notes).toContain(direct)
    expect(fixed.note.links).toEqual([colour.id, other.id])
    expect(fixed.note.body).not.toContain('[[')
    expect(indexNotes(fixed.data.notes).outgoing.get(fixed.note.id)).toEqual([colour, other])
    expect(matchesPublication(fixed.data, getBoard(fixed.data)!)).toBe(true)
    expect(publish(fixed.data, saved, repair).data).toBe(fixed.data)
  },
)

it('separates a legacy pin with two references from a note skipped at publication', () => {
  const board = addPin(colourBoard(), { noteId: 'missing' }, 'question')
  board.items[0] = { ...board.items[0], source: river }
  const options = { title: 'Perception', includeOutline: true }
  const first = publish({ ...blank(), notes: [colour] }, board, options)
  const saved = getBoard(first.data)!
  expect(unavailableNotes(saved.items, first.data.notes)).toEqual(new Set([saved.items[1].id]))
  expect(matchesPublication(first.data, saved)).toBe(true)
  const edited = saveNote(first.data, first.note, { ...first.note, body: 'My own words.', links: [] })
  const lost = new Set([saved.items[0].id])
  expect(publicationState(edited, saved)).toEqual({
    status: 'broken',
    noteGaps: lost,
    passageGaps: lost,
  })
  const fixed = publish(edited, saved, { ...options, repairOf: first.note.id })
  expect(indexNotes(fixed.data.notes).outgoing.get(fixed.note.id)).toMatchObject([
    { id: colour.id },
    { source: river },
  ])
  expect(matchesPublication(fixed.data, getBoard(fixed.data)!)).toBe(true)
  expect(publish(fixed.data, saved, options).data).toBe(fixed.data)
})

it('keeps wiki punctuation from an imported note title out of generated links', () => {
  const pinned = { ...colour, title: 'Reading [[Light]]' }
  const other = { ...colour, id: 'other', title: 'Light' }
  const first = publish({ ...blank(), notes: [pinned, other] }, colourBoard(), {
    title: 'Perception',
    includeOutline: true,
  })
  expect(first.note.links).toEqual([pinned.id])
  expect(indexNotes(first.data.notes).outgoing.get(first.note.id)).toEqual([pinned])
})

it('checks a large set of passage pins without scanning the whole library for every citation', () => {
  let reads = 0
  const board = { ...newBoard('What changes?'), draft: 'Compare each occurrence.' }
  const items = Array.from({ length: 500 }, (_, i) => ({
    id: 'p' + i,
    lane: 'support' as const,
    title: '',
    source: { ...river, page: i + 1 },
  }))
  const notes = items.map((item) => ({
    id: 'n' + item.id,
    title: 'Note ' + item.id,
    body: '',
    links: [],
    tags: [],
    created: 1,
    updated: 1,
    get source() {
      reads++
      return item.source
    },
  }))
  const result = publish(
    { ...blank(), notes },
    { ...board, items },
    { title: board.title, includeOutline: true },
  )
  expect(matchesPublication(result.data, getBoard(result.data, board.id)!)).toBe(true)
  expect(indexNotes(result.data.notes).outgoing.get(result.note.id)).toHaveLength(notes.length)
  expect(reads).toBeLessThan(notes.length * 12)
})
