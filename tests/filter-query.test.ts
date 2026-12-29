import { expect, it } from 'vitest'
import { parseQuery, scopedQuery, scopes } from '../src/navigation/useWorkspaceSearch'
import { latest } from '../src/recentNotes'
import type { Note } from '../src/types'

it('applies only a leading scope and keeps literal colons, tags and punctuation', () => {
  const cases = [
    ['', 'all', ''],
    [' NoteS: ', 'note', ''],
    ['Note: book: memory', 'note', 'book: memory'],
    ['card:朝ご飯', 'card', '朝ご飯'],
    ['  books: ice  sheet ', 'book', 'ice  sheet'],
    ['bookmark:south buoy', 'bookmark', 'south buoy'],
    [' BOOKMARKS:  ', 'bookmark', ''],
    ['\\bookmark: spring', 'all', 'bookmark: spring'],
    ['HIGHLIGHTs:\tp 12', 'highlight', 'p 12'],
    ['BOARD:> How?', 'board', '> How?'],
    ['Action: Atlas', 'action', 'Atlas'],
    ['>Atlas', 'action', 'Atlas'],
    ['\\> test', 'all', '> test'],
    ['\\note: week 3', 'all', 'note: week 3'],
    ['#journal note: 12:00', 'all', '#journal note: 12:00'],
    ['author:Patel', 'all', 'author:Patel'],
  ]
  for (const [input, scope, term] of cases) expect(parseQuery(input)).toEqual({ scope, term })
})

it('changes filter without interpreting a scoped term a second time', () => {
  for (const [scope] of scopes) {
    for (const term of [
      '',
      'Ocean currents',
      'BOOK: loess',
      'bookmarks: tide',
      '>',
      '\\chapter',
      '#SRS',
      '> review',
    ])
      expect(parseQuery(scopedQuery(scope, term))).toEqual({ scope, term })
  }
})

it('keeps the 5 and 28 most recent notes stable when timestamps tie, without reordering the library', () => {
  for (const n of [0, 4, 37, 2000]) {
    const source = Array.from({ length: n }, (_, i) => ({
      id: String(i),
      updated: (i * 13) % 23,
    })) as Note[]
    const original = source.slice()
    const all = source.slice().sort((a, b) => b.updated - a.updated)
    for (const k of [0, 1, 5, 28]) expect(latest(source, k)).toEqual(all.slice(0, k))
    expect(source).toEqual(original)
  }
})
