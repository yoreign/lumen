import { describe, expect, test } from 'vitest'
import { splitPassage } from '../../src/reader/passages'

describe('keyboard passage boundaries', () => {
  test('keeps a short paragraph whole and preserves raw source offsets', () => {
    expect(splitPassage('First. Second.', 60, 9)).toEqual([{ start: 9, end: 23 }])
    const sentence = 'Radiation warms the surface.'
    const text = sentence + '   ' + sentence + '\n' + sentence
    const spans = splitPassage(text, 40, 12)
    expect(spans.map((s) => text.slice(s.start - 12, s.end - 12))).toEqual([
      sentence,
      sentence,
      sentence,
    ])
  })
  test('splits run-on text near words and keeps supplementary characters intact', () => {
    const text = 'Bright water '.repeat(18) + '☀️' + '🌊'.repeat(34)
    const pieces = splitPassage(text, 31).map((s) => text.slice(s.start, s.end))
    expect(
      pieces.every(
        (p) => p.length > 0 && p.length <= 31 && !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(p),
      ),
    ).toBe(true)
    expect(pieces.join('').replaceAll(' ', '')).toBe(text.replaceAll(' ', ''))
    expect(pieces[0]).toBe('Bright water Bright water')
  })
})
