import { expect, it } from 'vitest'
import { delayMs, open, start, submit } from '../src/forecast/model'
import {
  correction,
  filterRecall,
  identity,
  recallBooks,
  recallEntries,
} from '../src/library/bookRecall'
import { joinPassages } from '../src/passages'
import { blank, seed } from '../src/seed'
import type { Highlight, Library, Note, Source } from '../src/types'

const sample = seed().data
const [other, book] = sample.books
const source: Source = {
  bookId: book.id,
  page: 2,
  quote: 'Adjust again',
  start: 0,
  end: 15,
  fraction: 0,
}
const note = (id: string, citation: Source = source, body = 'Too soon'): Note => ({
  id,
  title: 'One intervention',
  body,
  question: 'What happens next?',
  source: citation,
  tags: ['Timing'],
  links: [],
  created: 1,
  updated: 2,
})
const mark = (id: string, changes: Partial<Source> = {}): Highlight => ({
  ...source,
  ...changes,
  id,
  color: 'mint',
})
const library = (notes: Note[], highlights: Highlight[] = []): Library => ({
  ...blank(),
  books: [book, other],
  notes,
  highlights,
})
const waiting = start(
  undefined,
  { id: 'check', noteId: 'pending', prediction: 'unsure', cue: 'When?', reference: 'Too soon' },
  0,
)!

it('finds the thermostat example in a saved note, independently of the published quote', () => {
  const { items, withheld } = recallEntries(book, sample)
  expect(withheld).toBe(false)
  expect(items).toHaveLength(5)
  const [match] = filterRecall(items, '  THERMOSTAT  ')
  expect(match.title).toBe('Delays in a system')
  expect(match.source.quote).toBe('A delayed response can lead to overcorrection.')
  expect(filterRecall(items, 'overcorrection')).toEqual([match])
  expect(filterRecall(items, '   ')).toBe(items)
  expect(filterRecall(items, 'unknown')).toEqual([])
})

it('excludes cards, bookmarks, missing books and empty references even when a question exists', () => {
  const empty = { ...source, quote: '  ' }
  const data: Library = {
    ...library(
      [note('blank', empty, '\n '), note('removed', { ...source, bookId: 'gone' })],
      [mark('spaces', empty)],
    ),
    cards: sample.cards,
  }
  const bookmarked = { ...book, bookmarks: [{ page: 2, fraction: 0, label: 'A useful place' }] }
  expect(recallBooks(data)).toEqual(new Set())
  expect(recallEntries(bookmarked, data)).toEqual({ items: [], withheld: false })
  expect(recallEntries({ ...book, id: 'gone' }, data).items).toHaveLength(0)
})

it('orders saved passages, text-only page notes and quote-only citations as in the notebook', () => {
  const data = library(
    [note('later', { ...source, fraction: 0.5 }, ''), note('page', { ...source, page: 1, quote: '' })],
    [mark('right', { start: 17, end: 31 }), mark('left'), mark('other', { bookId: other.id })],
  )
  const { items } = recallEntries(book, data)
  expect(recallBooks(data)).toEqual(new Set([book.id, other.id]))
  expect(items.map((row) => row.id)).toEqual(['page', 'left', 'right', 'later'])
  expect(filterRecall(items, 'Mint')).toEqual(items.slice(1, 3))
  expect(filterRecall(items, 'NEXT?')).toEqual([items[0], items[3]])
  expect(filterRecall(items, 'timing')).toEqual([items[0], items[3]])
  expect(data.highlights[0].id).toBe('right')
})

it('withholds the pending note, its mark, the same span and repeated text until submission', () => {
  const data = library(
    [
      note('pending', { ...source, highlightId: 'original' }),
      note('same-span', { ...source, quote: 'Revised' }, 'A distinct note'),
    ],
    [
      mark('original', { quote: 'Longer excerpt', end: 30 }),
      mark('copy', { start: 42, end: 65, quote: ' Adjust\n again  ' }),
    ],
  )
  const answering = open(waiting, 'check', delayMs)
  for (const forecast of [waiting, answering]) {
    const hidden = { ...data, forecast }
    expect(recallBooks(hidden)).toEqual(new Set())
    expect(recallEntries(book, hidden)).toEqual({ items: [], withheld: true })
    expect(recallEntries(other, hidden).withheld).toBe(false)
  }
  const submitted = { ...data, forecast: submit(answering, 'check', 'My answer', delayMs) }
  expect(recallBooks(submitted)).toEqual(new Set([book.id]))
  expect(recallEntries(book, submitted)).toEqual(recallEntries(book, data))
})

it('keeps unrelated notes and copies of a citation distinct from the frozen reference', () => {
  const page = { bookId: book.id, page: 2, quote: '' }
  const data = {
    ...library(
      [note('pending'), note('page', page, 'A different idea')],
      [mark('next', { page: 3 }), mark('edition', { bookId: other.id })],
    ),
    forecast: waiting,
  }
  expect(recallBooks(data)).toEqual(new Set([book.id, other.id]))
  expect(recallEntries(book, data).items.map((row) => row.id)).toEqual(['page', 'next'])
  expect(recallEntries(other, data).items.map((row) => row.id)).toEqual(['edition'])
  const plain = { ...data, notes: [note('pending', page), note('other', page, 'Another idea')] }
  expect(recallEntries(book, plain).items.map((row) => row.id)).toEqual(['other', 'next'])
})

it('withholds a later excerpt of a joined answer, even as a standalone mark on a different page', () => {
  const later = { ...source, page: 3, quote: 'Measure the change', start: 8, end: 26 }
  const joined = joinPassages([source, later])!
  const data = library(
    [note('pending', joined)],
    [mark('standalone', later), mark('other', { page: 3, quote: 'Rain', start: 29, end: 33 })],
  )
  const { items, withheld } = recallEntries(book, { ...data, forecast: waiting })
  expect(withheld).toBe(true)
  expect(items.map((item) => item.id)).toEqual(['other'])
})

it('withholds a frozen quotation after its note loses the citation, even across books', () => {
  const original = note('pending', source, '')
  const check = start(
    undefined,
    {
      id: 'saved',
      noteId: original.id,
      prediction: 'likely',
      cue: 'What next?',
      reference: original.source!.quote,
    },
    0,
  )!
  const data = library(
    [
      { ...original, source: undefined },
      note('copy', { ...source, bookId: other.id, quote: 'Different passage' }, ' Adjust\n again '),
      note('quoted', { ...source, page: 3, quote: 'Adjust\t again' }, 'Different body'),
    ],
    [mark('original')],
  )
  const answering = open(check, 'saved', delayMs)
  for (const forecast of [check, answering]) {
    const hidden = { ...data, forecast }
    expect(recallBooks(hidden)).toEqual(new Set())
    expect(recallEntries(book, hidden)).toEqual({ items: [], withheld: true })
    expect(recallEntries(other, hidden)).toEqual({ items: [], withheld: true })
  }
  const submitted = { ...data, forecast: submit(answering, 'saved', null, delayMs) }
  expect(recallBooks(submitted)).toEqual(new Set([book.id, other.id]))
  expect(recallEntries(book, submitted)).toEqual(recallEntries(book, data))
  expect(recallEntries(other, submitted)).toEqual(recallEntries(other, data))
})

it('requires whole-text matches for the frozen answer and preserves other items on the page', () => {
  const data = {
    ...library(
      [
        note('pending', source, 'Edited since predicting'),
        note('distinct', { ...source, quote: '', page: 1 }, 'Too soon for a conclusion'),
      ],
      [
        mark('exact', { page: 1, quote: ' Too\u00a0soon ' }),
        mark('case', { page: 1, quote: 'too soon' }),
      ],
    ),
    forecast: waiting,
  }
  expect(recallBooks(data)).toEqual(new Set([book.id]))
  expect(recallEntries(book, data).items.map((row) => row.id)).toEqual(['case', 'distinct'])
})

it('keeps identity compact while detecting edits, reused IDs and changed citation details', () => {
  const original = note('saved', source, 'Private writing'.repeat(10_000))
  const stamp = (change: Partial<Note>) =>
    identity(recallEntries(book, library([{ ...original, ...change }])).items[0])
  const key = stamp({})
  expect(key.length).toBeLessThan(100)
  expect(key).not.toContain('Private')
  const { quote, ...location } = source
  expect(stamp({ source: { quote, ...location } })).toBe(key)
  for (const change of [
    { title: 'Edited' },
    { updated: 3 },
    { id: 'another' },
    { body: original.body.slice(0, -1) + '!' },
    { source: { ...source, fraction: 0.1 } },
    { source: { ...source, highlightId: 'reference' } },
    { source: { ...source, quote: 'Adjust once' } },
  ])
    expect(stamp(change)).not.toBe(key)
})

it('starts a new correction with the precise source and only the selected note link', () => {
  const marked = mark('second', { start: 100, end: 118 })
  const data = library([note('original')], [mark('first'), marked])
  const { items } = recallEntries(book, data)
  const body = '  My first line\nMy second line.'
  expect(correction(items[1], body)).toEqual({ body, source, tags: ['Timing'], links: ['original'] })
  expect(correction(items[2], '')).toEqual({
    body: '',
    source: { ...source, start: 100, end: 118, highlightId: 'second' },
    tags: [],
    links: [],
  })
  expect(identity(items[0])).not.toBe(identity(items[2]))
})
