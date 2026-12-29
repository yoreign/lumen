import { describe, expect, it, vi } from 'vitest'
import { compareText, type TextRun } from '../src/recall/compareText'

function changed(runs: TextRun[]) {
  return runs.filter((r) => r.changed).map((r) => r.text)
}

describe('typed text comparison', () => {
  it('compares canonical spellings but keeps both original strings', () => {
    const typed = 'Cafe\u0301'
    const expected = 'Café'
    expect(compareText(typed, expected)).toEqual({
      typed: [{ text: typed, changed: false }],
      expected: [{ text: expected, changed: false }],
      firstDifference: undefined,
    })
  })

  it.each([
    ['résume', 'résumé', 6, ['e'], ['é']],
    ['cafe', 'Café', 1, ['c', 'e'], ['C', 'é']],
    ['駅前', '駅の前', 2, [], ['の']],
    ['אבג', 'אדג', 2, ['ב'], ['ד']],
    ['👩‍💻a', '👩‍💻b', 2, ['a'], ['b']],
    ['A👩🏽‍🎓Z', 'A👩🏽‍🔬Z', 2, ['👩🏽‍🎓'], ['👩🏽‍🔬']],
    [' extra  space ', 'extra space', 1, [' ', ' ', ' '], []],
    ['lettter', 'letter', 5, ['t'], []],
    ['H2O', 'H₂O', 2, ['2'], ['₂']],
    ['hat', 'that', 1, [], ['t']],
    ['un', 'un dos', 3, [], [' dos']],
    ['abc', 'xyz', 1, ['abc'], ['xyz']],
  ] as const)('preserves and aligns “%s” with “%s”', (a, b, first, left, right) => {
    const result = compareText(a, b)!
    expect(result.firstDifference).toBe(first)
    expect(changed(result.typed)).toEqual(left)
    expect(changed(result.expected)).toEqual(right)
    expect(result.typed.map((r) => r.text).join('')).toBe(a)
    expect(result.expected.map((r) => r.text).join('')).toBe(b)
  })

  it('limits each line by both raw length and visible graphemes', () => {
    const max = 'e\u0301'.repeat(80)
    expect(compareText(max, max)).toBeDefined()
    const cluster = 'A' + '\u0301'.repeat(255)
    expect(compareText(cluster, cluster)).toBeDefined()
    for (const line of [
      max + 'e',
      cluster + '\u0301',
      '',
      '   ',
      'a\nb',
      'a\rb',
      'a\u2028b',
      'a\u2029b',
      String.raw`\(x\)`,
      String.raw`\[x\]`,
      '$$x$$',
    ]) {
      expect(compareText('x', line)).toBeUndefined()
      expect(compareText(line, 'x')).toBeUndefined()
    }
  })

  it('falls back to normal review when grapheme segmentation is unavailable', () => {
    vi.stubGlobal('Intl', Object.create(Intl, { Segmenter: { value: undefined } }))
    try {
      expect(compareText('hello', 'hello')).toBeUndefined()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
