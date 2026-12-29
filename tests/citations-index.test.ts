import { describe, expect, it } from 'vitest'
import { citationIndex } from '../src/library/citations'
import type { Flashcard } from '../src/recall/types'
import type { Board, Highlight, Note, Source } from '../src/types'

const first: Source = { bookId: 'tides', page: 2, quote: 'Moon phases', start: 0, end: 11 }
const second: Source = { ...first, start: 30, end: 41 }
const legacy: Source = { bookId: 'tides', page: 2, quote: first.quote }
const empty = { notes: [], cards: [], boards: [] }
const mark = (id: string, source = first): Highlight => ({ ...source, id, color: 'yellow' })
const note = (id: string, source?: Source): Note => ({
  id,
  title: first.quote,
  body: '',
  source,
  tags: [],
  links: [],
  created: 0,
  updated: 0,
})
const card = (id: string, source?: Source, noteId?: string): Flashcard => ({
  id,
  source,
  noteId,
  front: 'What changes?',
  back: first.quote,
  deck: 'Study',
  created: 0,
  updated: 0,
  due: 0,
})
const board = (id: string, sources: Source[]): Board => ({
  id,
  title: 'What affects tidal range?',
  draft: '',
  created: 0,
  updated: 0,
  items: sources.map((source, i) => ({ id: String(i), lane: 'support', title: '', source })),
})

describe('citations of saved highlights', () => {
  it('keeps repeated occurrences, pages and books separate, including uncited marks', () => {
    const highlights = [
      mark('a'),
      mark('b', second),
      mark('c', { ...first, page: 3 }),
      mark('d', { ...first, bookId: 'waves' }),
    ]
    const n = note('n', { ...second, quote: '  Moon\n\tphases  ' })
    const c = card('c', { ...first, page: 3, highlightId: 'deleted' })
    const index = citationIndex({ highlights, notes: [n], cards: [c] })
    expect([...index.keys()]).toEqual(['a', 'b', 'c', 'd'])
    expect(index.get('a')).toEqual(empty)
    expect(index.get('b')?.notes[0]).toBe(n)
    expect(index.get('c')?.cards[0]).toBe(c)
    expect(index.get('d')).toEqual(empty)
    expect(citationIndex({ highlights, notes: [], cards: [] }).get('b')).toEqual(empty)
    expect(citationIndex({ highlights: [], notes: [n], cards: [c] }).size).toBe(0)
  })

  it('resolves an ambiguous span only when its live ID agrees, regardless of fraction', () => {
    const highlights = [mark('a'), mark('b', { ...first, fraction: 0 }), mark('c')]
    const linked = note('linked', { ...legacy, highlightId: 'b', fraction: 0.7 })
    const index = citationIndex({
      highlights,
      notes: [note('unspecified', first), linked, note('stale', { ...first, highlightId: 'gone' })],
      cards: [],
    })
    expect(index.get('a')).toEqual(empty)
    expect(index.get('b')).toEqual({ ...empty, notes: [linked] })
    expect(index.get('c')).toEqual(empty)
  })

  it('never redirects a conflicting live ID, even to another exact occurrence', () => {
    const bad: Source[] = [
      second,
      { ...first, bookId: 'waves' },
      { ...first, page: 3 },
      { ...first, quote: 'moon phases' },
      { ...first, quote: 'Moonphases' },
      { ...first, end: 12 },
      { ...legacy, start: 1 },
      { ...legacy, end: 12 },
    ]
    const index = citationIndex({
      highlights: [mark('a'), mark('b', second)],
      notes: bad.map((s, i) => note(String(i), { ...s, highlightId: 'a' })),
      cards: [],
    })
    expect(index.get('a')).toEqual(empty)
    expect(index.get('b')).toEqual(empty)
  })

  it('requires two valid raw offsets for an independent selection or a deleted ID', () => {
    const positions: Partial<Source>[] = [
      {},
      { fraction: 0 },
      { fraction: 0.3 },
      { start: 0 },
      { end: 11 },
      { start: -1, end: 11 },
      { start: 0.5, end: 11 },
      { start: 1, end: 1 },
      { start: 0, end: Infinity },
      { start: 0, end: 11, quote: ' \t ' },
    ]
    for (const position of positions) {
      const source = { ...legacy, ...position }
      const index = citationIndex({
        highlights: [mark('exact'), mark('other', source)],
        notes: [note('before', source)],
        cards: [card('after', { ...source, highlightId: 'old' })],
      })
      expect(index.get('exact')).toEqual(empty)
      expect(index.get('other')).toEqual(empty)
    }
  })

  it('uses the raw end even when the start and normalized quotation are identical', () => {
    const longer = { ...first, end: 12 }
    const n = note('before', { ...longer, quote: 'Moon  phases' })
    const c = card('after', { ...first, highlightId: 'old' })
    const index = citationIndex({
      highlights: [mark('a'), mark('b', longer)],
      notes: [n],
      cards: [c],
    })
    expect(index.get('a')).toEqual({ ...empty, cards: [c] })
    expect(index.get('b')).toEqual({ ...empty, notes: [n] })
  })

  it('allows a live ID to identify an unpositioned legacy mark pinned to a board', () => {
    const pin = board('one', [{ ...legacy, highlightId: 'old' }])
    const index = citationIndex({
      highlights: [mark('old', legacy)],
      notes: [note('unpositioned', legacy)],
      cards: [card('no-id', first)],
      boards: [pin],
    })
    expect(index.get('old')).toEqual({ ...empty, boards: [pin] })
  })

  it('requires complementary partial offsets on a live ID to form a possible span', () => {
    const n = note('right', { ...legacy, end: 41, highlightId: 'a' })
    const index = citationIndex({
      highlights: [mark('a', { ...legacy, start: 30 })],
      notes: [note('wrong', { ...legacy, end: 11, highlightId: 'a' }), n],
      cards: [],
    })
    expect(index.get('a')).toEqual({ ...empty, notes: [n] })
  })

  it('uses only direct sources and lists each board once per passage', () => {
    const a = note('note-a', first)
    const b = { ...card('card-b', second, a.id), suspended: true }
    const buried = { ...card('later', second), buriedUntil: 8_000_000_000_000_000 }
    const one = board('one', [first, second, { ...first, highlightId: 'a' }])
    const two = board('two', [second])
    two.items.push({ id: 'linked', lane: 'question', title: first.quote, noteId: a.id })
    const index = citationIndex({
      highlights: [mark('a'), mark('b', second)],
      notes: [a, note('no-source')],
      cards: [b, card('indirect', undefined, a.id), buried],
      boards: [one, two],
    })
    expect(index.get('a')).toEqual({ notes: [a], cards: [], boards: [one] })
    expect(index.get('b')).toEqual({ notes: [], cards: [b, buried], boards: [one, two] })
  })

  it('keeps full literal quotes and arbitrary key components distinct', () => {
    const prefix = '海🌙\u0000 ["\\"] / '.repeat(80)
    const sources = [
      { ...first, bookId: 'part:2:0:11', quote: 'x' },
      { ...first, bookId: 'part', quote: '2:0:11:x' },
      { ...first, quote: prefix + 'A' },
      { ...first, quote: prefix + 'B' },
    ]
    const ids = ['__proto__', 'constructor', '🌙', 'a\u0000b']
    const highlights = sources.map((s, i) => mark(ids[i], s))
    const notes = sources.map((s, i) => note(String(i), s))
    const index = citationIndex({ highlights, notes, cards: [] })
    for (const [i, id] of ids.entries()) expect(index.get(id)?.notes).toEqual([notes[i]])
  })

  it('indexes a heavily annotated chapter without scanning all marks per citation', () => {
    const sources = Array.from({ length: 20_000 }, (_, i) => ({
      ...first,
      start: i * 12,
      end: i * 12 + 11,
    }))
    const highlights = sources.map((s, i) => mark(String(i), s))
    const notes = sources.map((s, i) => note(String(i), s))
    const cards = sources.map((s, i) => card(String(i), { ...s, highlightId: String(i) }))
    const index = citationIndex({ highlights, notes, cards })
    expect(index.size).toBe(sources.length)
    expect(
      highlights.every(({ id }, i) => {
        const hits = index.get(id)!
        return hits.notes[0] === notes[i] && hits.cards[0] === cards[i]
      }),
    ).toBe(true)
  })
})
