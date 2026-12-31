import { expect, it } from 'vitest'
import { fromHighlight, samePassage } from '../../src/passages'
import { bookEntries, matches, readingLog } from '../../src/reader/bookLog'
import type { Book, Highlight, Library, Note } from '../../src/types'
import {
  entrySource,
  saveHighlight,
  setFlag,
  setMarkVisible,
  usedEntries,
} from '../../src/zettel/references'

const book: Book = {
  id: 'sky',
  title: 'Sky',
  author: 'Reader',
  format: 'pdf',
  pages: 10,
  page: 2,
  fraction: 0,
  updated: 0,
}
const baseline: Library = {
  books: [book],
  notes: [],
  cards: [],
  highlights: [],
  positions: {},
  logs: [],
}
const mark: Highlight = {
  bookId: book.id,
  page: 2,
  id: 'first',
  start: 1,
  end: 17,
  quote: 'Clouds disperse.',
  color: 'mint',
}
const repeated = { ...mark, id: 'second', start: 102, end: 118 }

it('keeps one row and one quote per highlighted span in the reference note and exported log', () => {
  const data = saveHighlight(saveHighlight(baseline, repeated), mark)
  const [second, first] = data.notes
  const changed = { ...first, body: 'Compare this with <summer>.', tags: ['Observations'] }
  const saved = setFlag({ ...data, notes: [second, changed] }, first.id, true)
  const rows = bookEntries(book, saved)
  expect(rows.map((row) => row.id)).toEqual([first.id, second.id])
  expect(rows[0]).toMatchObject({
    kind: 'note',
    note: { flagged: true },
    mark: { id: 'first' },
    source: { entryId: first.id, highlightId: 'first' },
  })
  for (const term of ['clouds', 'mint', 'observations', 'summer'])
    expect(matches(rows[0], term)).toBe(true)
  expect(matches(rows[1], 'summer')).toBe(false)
  expect(usedEntries(saved).size).toBe(0)
  const markdown = readingLog(book, rows)
  expect(markdown.match(/^> Clouds disperse\.$/gm)).toHaveLength(2)
  expect(markdown.match(/^### Reference entry/gm)).toHaveLength(2)
  expect(markdown).toContain('Compare this with &lt;summer&gt;.')
  expect(markdown).not.toContain('<summer>')
})

it.each(['pdf', 'epub'] as const)(
  'presents a passage and a page comment without exposing their stored titles in a %s log',
  (format) => {
    const volume = { ...book, format }
    const created = saveHighlight(baseline, mark)
    const passage = {
      ...created.notes[0],
      title: 'Old heading',
      body: 'Drifting slowly.',
      tags: ['cloud cover', 'summer'],
      flagged: true,
    }
    const comment = {
      ...passage,
      id: 'page',
      title: 'Other heading',
      source: { bookId: volume.id, page: 3, quote: '' },
      body: 'A darker sky.',
      tags: ['weather'],
    }
    const rows = bookEntries(volume, { ...created, notes: [passage, comment] })
    const unit = format === 'pdf' ? 'Page' : 'Section'
    for (const query of ['old heading', 'clouds disperse', '#cloud cover', '#summer', 'drifting'])
      expect(matches(rows[0], query, format)).toBe(true)
    expect(matches(rows[1], unit.toLowerCase() + ' 3', format)).toBe(true)
    const log = readingLog(volume, rows)
    expect(log).toContain('## ' + unit + ' 2\n\n### Reference entry\n\n> Clouds disperse.')
    expect(log).toContain('## ' + unit + ' 3\n\n### Reference entry\n\nA darker sky.')
    expect(log).toContain('#cloud cover #summer')
    expect(log).toContain('#weather')
    for (const text of [passage.body, comment.body, mark.quote]) expect(log.split(text)).toHaveLength(2)
    expect(log).not.toMatch(/Old heading|Other heading/)
    expect(rows[0]).toMatchObject({ note: { title: 'Old heading', flagged: true }, id: passage.id })
  },
)

it('retains the exact hidden mark and updates it in place when recolored', () => {
  const created = saveHighlight(baseline, mark)
  const old = { ...created.notes[0], body: 'Temporary shade' }
  const hidden = setMarkVisible(setFlag({ ...created, notes: [old] }, old.id, true), old.id, false)
  expect(bookEntries(book, hidden)).toMatchObject([
    { id: old.id, mark: { hidden: true, color: 'mint' } },
  ])
  const citation = fromHighlight(hidden.highlights[0])
  expect(citation).toEqual({
    bookId: book.id,
    page: 2,
    start: 1,
    end: 17,
    quote: mark.quote,
    highlightId: mark.id,
    entryId: old.id,
  })
  expect(samePassage(citation, { ...citation, entryId: 'different' })).toBe(false)
  const recolored = saveHighlight(hidden, { ...mark, color: 'rose' })
  expect(recolored.highlights).toMatchObject([{ id: mark.id, color: 'rose', hidden: false }])
  expect(bookEntries(book, recolored)).toMatchObject([
    { id: old.id, note: { flagged: true, body: 'Temporary shade' }, mark: { color: 'rose' } },
  ])
})

it('keeps two comments at a page distinct and includes secondary citations without duplicating a flashcard', () => {
  const page = { bookId: book.id, page: 3, quote: '', fraction: 0.25 }
  const first: Note = {
    id: 'one',
    title: 'First',
    body: 'Fog.',
    source: page,
    role: 'reference',
    created: 0,
    updated: 0,
    tags: [],
    links: [],
  }
  const second: Note = { ...first, id: 'two', title: 'Second', body: 'Melt.' }
  const source = entrySource(second)!
  const main: Note = {
    ...first,
    id: 'claim',
    role: 'main',
    title: 'A claim',
    source: { ...page, bookId: 'lake' },
    sources: [{ ...page, bookId: 'lake' }, source],
  }
  const card = {
    id: 'recall',
    front: 'When?',
    back: 'Winter.',
    deck: 'Clouds',
    created: 0,
    updated: 0,
    due: 0,
    noteId: main.id,
    source,
  }
  const data = { ...baseline, notes: [first, second, main], cards: [card] }
  expect(samePassage(entrySource(first), source)).toBe(false)
  expect(samePassage(page, source)).toBe(false)
  expect(samePassage({ ...page, quote: 'Fog.' }, { ...source, quote: 'Fog.' })).toBe(false)
  expect(bookEntries(book, data).map((row) => [row.id, row.source.entryId])).toEqual([
    ['one', 'one'],
    ['two', 'two'],
    ['claim', 'two'],
    ['recall', 'two'],
  ])
  expect(usedEntries(data)).toEqual(new Set(['two']))
})
