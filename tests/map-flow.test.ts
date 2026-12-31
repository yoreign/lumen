import { expect, it } from 'vitest'
import { seed } from '../src/seed'
import { mapCards, newMap } from '../src/maps/model'
import { checkThought, keepThought, pairDraft, revisit, startPair } from '../src/maps/pair'
import { putBoard } from '../src/studio/model'
import { indexNotes } from '../src/links'
import { restoreVersion } from '../src/versions'
import { describe } from '../src/descriptions'

it('keeps the link label and the learner’s edited question when a paused pair becomes a note', () => {
  const { a, b, t } = setup()
  const question = 'What assumption is missing?'
  const held = pairDraft({ ...t, output: 'link', label: 'challenges', question }, a, b)
  expect(held.draft.body).toBe('Relationship · challenges\n\n' + t.answer)
  expect(held.draft.question).toBe(question)
  expect(revisit(held.bridge, { ...a, title: 'Changed title' }, b).question).toBe(question)
})

it('regenerates a default explanation prompt after a source is renamed', () => {
  const { a, b, t } = setup()
  const held = pairDraft({ ...t, output: 'card' }, a, b)
  const resumed = revisit(held.bridge, a, { ...b, title: 'Revised observation' })
  expect(resumed.question).toContain('Revised observation')
  expect(resumed.answer).toBe(t.answer)
})

function setup() {
  const lib = seed().data
  const [a, b] = [lib.notes[2], lib.notes[6]]
  const board = newMap('Paths through learning', 'train', [a.id, b.id])
  const data = putBoard(lib, board)
  const t = { ...startPair(board.id, a, b), answer: 'A reminder can cue a delayed correction.' }
  return { data, board, a, b, t }
}
it('keeps both sources intact, adds the new claim to this map and grades nothing', () => {
  const { data, a, b, t } = setup()
  const saved = keepThought(data, { ...t, title: 'A cue can help time a correction', makeCard: true })
  const child = saved.data.notes.at(-1)!
  expect(child.id).toBe(saved.noteId)
  expect(child.source).toBeUndefined()
  expect(child.question).toBe(t.question)
  expect(child.links).toEqual([a.id, b.id])
  expect(child.tags).toEqual(['memory', 'systems'])
  expect(saved.data.notes.slice(0, -1)).toEqual(data.notes)
  const board = saved.data.boards!.at(-1)!
  expect(board.structure?.steps.at(-1)?.noteId).toBe(child.id)
  expect(board.items).toHaveLength(0)
  const card = saved.data.cards.at(-1)!
  expect(mapCards(saved.data, board)).toContain(card)
  expect(card.noteId).toBe(child.id)
  expect(card.schedule).toBeUndefined()
  expect(saved.data.logs).toBe(data.logs)
  expect(saved.data.flow).toBe(data.flow)
})
it('saves a deliberate relationship as one reversible edit without inventing its reverse', () => {
  const { data, a, b, t } = setup()
  const saved = keepThought(data, { ...t, output: 'link', label: 'can time' })
  const idx = indexNotes(saved.data.notes)
  expect(idx.labels.get(a.id + '/' + b.id)).toMatchObject({ label: 'can time', reason: t.answer })
  expect(idx.incoming.get(b.id)).toContain(idx.byId.get(a.id))
  expect(idx.outgoing.get(b.id)).not.toContain(idx.byId.get(a.id))
  expect(saved.data.noteHistory).toHaveLength(1)
  const undone = restoreVersion(saved.data, saved.data.noteHistory![0], false)
  expect(undone.note.links).toEqual(a.links)
  expect(saved.data.cards).toBe(data.cards)
  expect(saved.data.boards).toBe(data.boards)
})
it('preserves an existing inline link and its earlier label through an edit', () => {
  const { data, a, b, t } = setup()
  const original = {
    ...data,
    notes: data.notes.map((n) => (n.id === a.id ? { ...n, body: 'See [[' + b.title + ']]' } : n)),
  }
  const prior = describe(original, a.id, b.id, { label: 'prior' })
  const updated = keepThought(prior, { ...t, output: 'link', label: 'revised' })
  expect(indexNotes(updated.data.notes).byId.get(a.id)?.links).toEqual(a.links)
  expect(updated.data.noteHistory![0].note.descriptions?.[0].label).toBe('prior')
})
it('card only leaves notes and maps unchanged and guards duplicates and stale pair IDs', () => {
  const { data, t, a, board } = setup()
  const draft = { ...t, output: 'card' as const }
  const out = keepThought(data, draft)
  expect(out.data.notes).toBe(data.notes)
  expect(out.data.boards).toBe(data.boards)
  expect(out.data.cards.at(-1)?.noteId).toBe(a.id)
  expect(checkThought(out.data, draft)).toMatch(/already/)
  expect(checkThought(data, { ...t, second: a.id })).toMatch(/pair/)
  expect(checkThought(data, { ...t, second: 'other' })).toMatch(/pair/)
  expect(checkThought(data, { ...t, title: a.title })).toMatch(/title/)
  expect(checkThought(data, { ...t, output: 'link' })).toMatch(/relationship/)
  expect(checkThought({ ...data, notes: [] }, t)).toMatch(/Restore/)
  expect(checkThought(putBoard(data, { ...board, hidden: true }), t)).toMatch(/pair/)
  expect(checkThought(data, { ...t, answer: '   ' })).toMatch(/own words/)
})

it('never embeds an overlong generated cue in a fallback note after a paired draft loses its map', () => {
  const { a, b, board } = setup()
  const t = startPair(board.id, { ...a, title: 'a'.repeat(2000) }, { ...b, title: 'b'.repeat(2000) })
  expect(t.question).toBe('')
})
