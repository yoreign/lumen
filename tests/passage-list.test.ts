import { expect, it } from 'vitest'
import { citationIndex } from '../src/library/citations'
import { matchingPassages, readingOrder, selection } from '../src/library/passageList'
import type { Book, Highlight, Note } from '../src/types'
import { fromHighlight } from '../src/passages'

const book = (id: string, title = id): Book => ({
  id,
  title,
  author: 'A. Writer',
  page: 3,
  pages: 5,
  updated: 1,
  format: 'epub',
  fraction: 0,
})
const mark = (id: string, bookId: string, page: number, start = 0, quote = 'A mark'): Highlight => ({
  id,
  bookId,
  page,
  start,
  end: start + quote.length,
  quote,
  color: 'mint',
})
const a = book('a', 'Zephyr')
const b = book('b', 'Papers')
const h = [
  mark('1', 'a', 4),
  mark('2', 'b', 2, 300),
  mark('3', 'b', 2, 0, 'A\nMARK'),
  mark('4', 'b', 1),
  mark('5', 'c', 1),
]
const order = (notes: Note[] = []) =>
  readingOrder([b, a], h, citationIndex({ highlights: h, notes, cards: [] }))
const cited = (i: number): Note => ({
  id: 'n' + i,
  title: 'Text',
  body: '',
  source: fromHighlight(h[i]),
  links: [],
  tags: [],
  created: 1,
  updated: 1,
})
const where = { id: '3', index: 1, query: '', all: false }

it('respects book ordering, page and original offsets and leaves the source array untouched', () => {
  expect(order().map((item) => item.mark.id)).toEqual(['4', '3', '2', '1'])
  expect(h.map((row) => row.id)).toEqual(['1', '2', '3', '4', '5'])
})

it('matches case, whitespace and compatibility variants without changing the quote', () => {
  const items = order([cited(2)])
  expect(matchingPassages(items, '  A  Ｍark ').matches).toHaveLength(4)
  expect(matchingPassages(items, 'a. writer').uncited).toHaveLength(3)
  expect(matchingPassages(items, 'PAPER').uncited).toHaveLength(2)
  expect(matchingPassages(items, 'Mint').matches[1].mark.quote).toBe('A\nMARK')
})

it('holds the selected ID across reorder and moves forward on citation, clamping at the end', () => {
  const reordered = order().reverse()
  expect(reordered[selection(reordered, where)].mark).toBe(h[2])
  const { uncited } = matchingPassages(order([cited(2)]), '')
  expect(uncited[selection(uncited, where)].mark).toBe(h[1])
  expect(selection(uncited, { ...where, index: 3 })).toBe(2)
  expect(selection([], where)).toBe(0)
})
