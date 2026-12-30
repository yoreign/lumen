import { expect, it } from 'vitest'
import { exampleTrain } from '../src/maps/example'
import { pairEvidence } from '../src/maps/pair'
import { seed } from '../src/seed'

function setup() {
  const { notes, books } = seed().data
  const board = exampleTrain()
  const [a, b] = board.structure.steps.map((s) => notes.find((n) => n.id === s.noteId)!)
  const before = pairEvidence(board, a, b, books)
  return { board, a, b, books, before }
}

it('opening a source or changing unrelated work leaves the comparison valid', () => {
  const { board, a, b, books, before } = setup()
  for (const book of books) {
    book.page++
    book.fraction = 0.3
    book.opened = Date.now()
  }
  board.draft = 'Draft for later'
  board.structure.steps[2].reason = 'A different stop'
  b.pinned = !b.pinned
  expect(pairEvidence(board, a, b, books)).toBe(before)
})

it('a changed citation, map reason, relationship or note order invalidates the comparison', () => {
  const { board, a, b, books, before } = setup()
  const source = { ...a.source!, quote: 'A new passage in the same book.' }
  expect(pairEvidence(board, { ...a, source }, b, books)).not.toBe(before)
  expect(pairEvidence(board, { ...a, sources: [a.source!, source] }, b, books)).not.toBe(before)
  expect(pairEvidence(board, a, b, [])).not.toBe(before)
  expect(pairEvidence(board, b, a, books)).not.toBe(before)
  const descriptions = [{ to: a.id, label: 'revises', reason: 'The next attempt differs.' }]
  expect(pairEvidence(board, a, { ...b, descriptions }, books)).not.toBe(before)
  board.structure.steps[1].reason = 'Use this as a counterexample.'
  expect(pairEvidence(board, a, b, books)).not.toBe(before)
})
