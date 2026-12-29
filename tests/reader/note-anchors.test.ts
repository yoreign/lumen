import { describe, expect, test } from 'vitest'
import { noteAnchors } from '../../src/reader/noteAnchors'
import { verifiedSpan, type Passage } from '../../src/reader/text'
import type { Book, Note, Source } from '../../src/types'

function note(quote: string, place: Partial<Source> = {}): Note {
  return {
    id: 'test',
    title: quote,
    body: '',
    links: [],
    tags: [],
    created: 0,
    updated: 0,
    source: { bookId: 'book', page: 1, quote, ...place },
  }
}

function inspect(text: string, notes: Note[], format: Book['format'] = 'epub') {
  const positions: [number, number][] = []
  const anchors = noteAnchors(
    {
      text,
      verified: (p: Passage) => verifiedSpan(text, p),
      rangeAt: (start, end) => {
        positions.push([start, end])
        return {} as Range
      },
    },
    notes,
    format,
  )
  return { positions, counts: anchors.map((item) => item.notes.length) }
}

describe('linked note underlines', () => {
  test('uses the cited occurrence, groups shared ranges and keeps overlaps', () => {
    const one = note('rain', { start: 6, end: 10 })
    expect(
      inspect('rain, rain today', [
        one,
        { ...one, id: 'other' },
        note('rain today', { start: 6, end: 16 }),
      ]),
    ).toEqual({
      positions: [
        [6, 10],
        [6, 16],
      ],
      counts: [2, 1],
    })
  })

  test('marks only complete, unique early EPUB quotes and skips page and transcription citations', () => {
    const prefix = 'a'.repeat(513)
    const text = 'ababa ' + prefix + ' ocean'
    expect(
      inspect(text, [
        note('aba'),
        note(prefix + ' lake'),
        note(''),
        note('   '),
        note('ababa', { fraction: 0 }),
        note('ocean'),
      ]).positions,
    ).toEqual([[520, 525]])
    expect(inspect('ocean', [note('ocean'), note('ocean', { fraction: 0.4 })], 'pdf').positions).toEqual(
      [],
    )
  })

  test('does not fall back to a nearby phrase for stale, incomplete or invalid offsets', () => {
    const positions = [
      { start: 0, end: 4 },
      { start: 5 },
      { end: 9 },
      { start: 5.5, end: 9 },
      { start: -4, end: 9 },
      { start: 5, end: 99 },
      { start: 5, end: 5 },
    ]
    expect(
      inspect(
        'cold rain',
        positions.map((at) => note('rain', at)),
      ).positions,
    ).toEqual([])
  })

  test('verifies the full text despite PDF span spacing or an inserted EPUB paragraph break', () => {
    expect(inspect('Coldwater', [note('Cold water', { start: 0, end: 9 })], 'pdf').positions).toEqual([
      [0, 9],
    ])
    const position = { start: 4, end: 9, quote: 'water' }
    expect(verifiedSpan('Cold\nwater', position, (at) => at + 1)).toEqual({ start: 5, end: 10 })
  })

  test('creates a single range for each location on a heavily annotated long chapter', () => {
    const text = 'ice, '.repeat(210_000)
    const notes = Array.from({ length: 600 }, (_, index) => {
      const start = (index % 300) * 3500
      return note('ice', { start, end: start + 3 })
    })
    const places = inspect(text, notes)
    expect(places.counts).toEqual(Array(300).fill(2))
    expect(places.positions.at(-1)).toEqual([1_046_500, 1_046_503])
  })
})
