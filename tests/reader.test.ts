import { describe, expect, test } from 'vitest'
import { localFile } from '../src/reader/epub'
import { findText } from '../src/reader/text'

describe('EPUB references', () => {
  test('resolves sibling, nested, percent-encoded and in-document references', () => {
    const chapter = 'OPS/Text/chapter.xhtml'
    expect(localFile(chapter, '../Images/front%20cover.jpg')).toBe('OPS/Images/front cover.jpg')
    expect(localFile(chapter, './b.xhtml?edition=2#fig')).toBe('OPS/Text/b.xhtml')
    expect(localFile(chapter, '#heading')).toBe(chapter)
    expect(localFile(chapter, '/Text/one.xhtml')).toBe('Text/one.xhtml')
    expect(localFile('root.opf', 'story.xhtml')).toBe('story.xhtml')
  })
  test('keeps remote and out-of-archive references unresolved', () => {
    for (const href of [
      '../../../outside',
      '%2E%2E/%2E%2E/outside',
      'https://example.org',
      '//example.org',
      'data:text/plain,hi',
      '',
    ]) {
      expect(localFile('OPS/chapter.xhtml', href)).toBe('')
    }
  })
})

describe('reading search', () => {
  test('escapes literal punctuation and keeps source offsets', () => {
    const phrase = 'a+b? (42) $1 [c] a+b?'
    expect(findText(phrase, 'A+B?')).toEqual([
      { start: 0, end: 4 },
      { start: 17, end: 21 },
    ])
    expect(findText(phrase, '(42) $1 [c]')).toEqual([{ start: 5, end: 16 }])
  })
  test('matches line breaks and PDF spans with no intervening space', () => {
    const text = 'a study\n   guide and a studyguide'
    const matches = findText(text, 'study guide')
    expect(matches.map((m) => text.slice(m.start, m.end))).toEqual(['study\n   guide', 'studyguide'])
  })
  test('returns bounded results for frequent or empty terms', () => {
    expect(findText('β'.repeat(1000), 'β', 2)).toHaveLength(2)
    expect(findText('some text', '   ')).toEqual([])
  })
})
