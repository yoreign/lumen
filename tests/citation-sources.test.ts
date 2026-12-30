import { expect, it } from 'vitest'
import { fromHighlight } from '../src/passages'
import { bookEntries } from '../src/reader/bookLog'
import { seed } from '../src/seed'
import { addPin, hasPin, newBoard, publish, samePassage } from '../src/studio/model'
import type { Highlight, Source } from '../src/types'

const passage = { bookId: 'guide-1', page: 2, quote: 'Ice and snow', start: 0, end: 17 }
const mark: Highlight = { ...passage, id: 'winter', color: 'mint', highlightId: 'previous' }

it.each([0, 0.625, 1])('keeps raw offsets, the mark’s own ID and fraction %s', (fraction) => {
  const original = Object.freeze({ ...mark, fraction })
  const source = fromHighlight(original)
  expect(source).toStrictEqual({ ...passage, fraction, highlightId: mark.id })
  expect(source.end).not.toBe(source.start! + source.quote.length)
  expect(original.highlightId).toBe('previous')
})

it('keeps absent location hints absent and copies only the citation into a notebook entry', () => {
  const { data } = seed()
  const book = data.books.find((item) => item.id === mark.bookId)!
  const legacy = { id: 'old', color: 'rose', bookId: book.id, page: 1, quote: '  Snow\ncover  ' }
  expect(fromHighlight(legacy)).toStrictEqual({
    bookId: book.id,
    page: 1,
    quote: legacy.quote,
    highlightId: 'old',
  })
  const rows = bookEntries(book, { notes: [], cards: [], highlights: [{ ...mark, fraction: 0 }] })
  expect(rows.find((item) => item.id === mark.id)).toStrictEqual({
    kind: 'highlight',
    id: mark.id,
    title: mark.quote,
    color: mark.color,
    source: { ...passage, highlightId: mark.id, fraction: 0 },
  })
})

it('distinguishes conflicting locations and IDs even when the words repeat', () => {
  const source = fromHighlight(mark)
  for (const change of [
    { bookId: 'guide-2' },
    { page: 1 },
    { quote: 'Ice and snow.' },
    { start: 1 },
    { end: 19 },
    { highlightId: 'summer' },
  ]) {
    const other = { ...source, ...change }
    expect(samePassage(source, other)).toBe(false)
    expect(samePassage(other, source)).toBe(false)
  }
  expect(samePassage(passage, { ...passage, end: 20 })).toBe(false)
})

it('recognizes an exact re-selection without treating an unlocated quote as a saved mark', () => {
  const source = fromHighlight(mark)
  const selected = { ...passage, fraction: 0.9 }
  const unlocated = { bookId: source.bookId, page: source.page, quote: source.quote }
  const legacy = { ...unlocated, highlightId: mark.id }
  expect(samePassage(source, selected)).toBe(true)
  expect(samePassage(selected, source)).toBe(true)
  expect(samePassage(source, legacy)).toBe(true)
  expect(samePassage(legacy, unlocated)).toBe(false)
  expect(samePassage(legacy, { ...legacy, highlightId: 'summer' })).toBe(false)
  expect(samePassage(unlocated, { ...unlocated })).toBe(true)
})

it('preserves page note and position-only pin behavior', () => {
  const page: Source = { bookId: 'guide-1', page: 1, quote: '' }
  expect(samePassage(page, { ...page })).toBe(true)
  expect(samePassage(page, undefined)).toBe(false)
  expect(samePassage(page, { ...page, fraction: 0 })).toBe(false)
  const bookmark = { ...page, fraction: 0.25 }
  expect(samePassage(bookmark, { ...bookmark })).toBe(true)
  expect(samePassage(bookmark, { ...bookmark, fraction: 0.75 })).toBe(false)
})

it('keeps each distinct pin and links its exact source note on publication', () => {
  const { data } = seed()
  const first = fromHighlight({ ...mark, fraction: 0 })
  const sources = [
    first,
    { ...first, end: 19 },
    { ...first, highlightId: 'summer' },
    { ...first, highlightId: 'autumn', start: 40, end: 57 },
  ]
  let board = newBoard('How does a lake change?')
  for (const source of sources) {
    expect(hasPin(board, { source })).toBe(false)
    board = addPin(board, { source }, 'support')
  }
  expect(addPin(board, { source: passage }, 'challenge')).toBe(board)
  const existing = { ...data.notes[0], source: first }
  const result = publish(
    { ...data, notes: [existing] },
    { ...board, draft: 'Compare these observations.' },
    { title: 'Seasonal differences', includeOutline: false },
  )
  const cited = result.data.notes.filter((n) => result.note.links.includes(n.id))
  // The pre-existing note keeps its legacy locator. Each new reference
  // entry, board pin and citation now share one stable entry ID.
  expect(cited).toHaveLength(sources.length)
  expect(cited[0]).toBe(existing)
  const entries = cited.slice(1).map((note, i) => ({ ...sources[i + 1], entryId: note.id }))
  expect(cited.slice(1).every((note) => note.role === 'reference')).toBe(true)
  const expected = [first, ...entries]
  expect(cited.map((n) => n.source)).toStrictEqual(expected)
  expect(result.data.boards?.find((b) => b.id === board.id)?.items.map((i) => i.source)).toStrictEqual(
    expected,
  )
  expect(result.note.sources).toStrictEqual(entries)
})
