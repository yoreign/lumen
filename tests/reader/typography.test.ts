import { it, expect } from 'vitest'
import { findText, textMatches } from '../../src/reader/findText'
import { verifiedSpan } from '../../src/reader/text'
import { bookSearch } from '../../src/reader/bookSearch'

const pieces = (source: string, term: string) =>
  findText(source, term).map(({ start, end }) => source.slice(start, end))

it.each([
  ['Cafe\u0301', 'CAFÉ'],
  ['école', 'e\u0301cole'],
  ['oﬃce', 'OFFICE'],
  ['co\u00adoperate', 'cooperate'],
  ['cooperate', 'co\u00adoperate'],
  ['ﬀ ﬂ ﬁ ﬃ ﬄ ﬅ ﬆ', 'FF fl fi ffi ffl st st'],
  ['A\u030a', 'Å'],
  ['한', '한'],
  ['か\u3099', 'が'],
  ['🇨🇦\nCafe\u0301 \u00adﬂex', '🇨🇦 café flex'],
])('locates the original printed span for %s without moving a UTF-16 boundary', (original, query) => {
  const prefix = '🌙 ﬂame e\u0301\u00ad… '
  const source = prefix + original + ' post'
  const span = { start: prefix.length, end: prefix.length + original.length }
  expect(findText(source, query)).toEqual([span])
  expect(verifiedSpan(source, { ...span, quote: original })).toEqual(span)
})

it('uses raw boundaries for hits near a skipped hyphen and counts a printed glyph once', () => {
  const source = '\u00adco\u00ad\u00adoperate\u00ad'
  expect(pieces(source, 'co')).toEqual(['co'])
  expect(pieces(source, 'operate')).toEqual(['operate'])
  expect(pieces(source, 'cooperate')).toEqual(['co\u00ad\u00adoperate'])
  expect(pieces(source, '\u00ad')).toEqual([])
  expect(pieces('ﬀﬃﬀ', 'f')).toEqual(['ﬀ', 'ﬃ', 'ﬀ'])
  expect(pieces('Oﬃce', 'ice')).toEqual(['ﬃce'])
  expect(pieces('Oﬃce', 'ffi')).toEqual(['ﬃ'])
  expect(pieces('Cafe\u0301 ﬃ', 'é f')).toEqual(['e\u0301 ﬃ'])
  expect(pieces('ﬃA\u030a', 'iÅ')).toEqual(['ﬃA\u030a'])
})

it('does not flatten mathematical notation or strip accents', () => {
  for (const [text, term] of [
    ['x²', 'x2'],
    ['H₂O', 'H2O'],
    ['½', '1/2'],
    ['𝐱', 'x'],
    ['é', 'e'],
    ['e\u0301', 'e'],
  ])
    expect(pieces(text, term)).toEqual([])
})

it('resumes after a raw checkpoint with mixed combining marks, emoji and typography', async () => {
  const token = '🌙 Cafe\u0301 co\u00adoperate oﬃce. '
  const text = token.repeat(8220)
  const index = bookSearch({ pages: 1, text: async () => text }, 'mixed', 'office')
  const { signal } = new AbortController()
  await index.scan(signal, () => {})
  expect(index.snapshot().total).toBe(8220)
  for (const i of [4095, 4096, 8197]) {
    const expected = i * token.length + token.indexOf('oﬃce')
    const result = (await index.batch(i, signal))[0].source
    expect(result).toMatchObject({ start: expected, end: expected + 4, quote: 'oﬃce' })
    expect(textMatches(text, 'office', expected).next().value).toEqual({
      start: expected,
      end: expected + 4,
    })
  }
})
