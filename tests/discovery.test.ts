import { it, expect } from 'vitest'
import { excerpt, visible, clue, textLimit } from '../src/discovery/rank'
import { suggestions, indexNotes, recommendationPass } from '../src/links'
import type { Note } from '../src/types'

const make = (title: string, body = '', tags: string[] = [], links: string[] = []): Note => ({
  id: title.replaceAll(/[^a-zA-Z0-9]/g, ''),
  title,
  body,
  tags,
  links,
  created: 100,
  updated: 120,
})

it('prioritizes literal mentions from either note or citation and keeps the direction inspectable', () => {
  const x = make('Paper folding', 'Relate this to LOCAL   symmetry.', ['Geometry'])
  const y = make('Local symmetry', 'Generalizes to a rotational pattern.', ['Physics'])
  const z = make('Cutting', 'The axis is special.', ['Geometry'])
  z.source = { bookId: 'book', page: 9, quote: 'Paper folding reveals a mirror plane.' }
  const other = make('Planes', 'A folding pattern.', ['Geometry'])
  const inBoth = make('A fold', 'Paper folding is instructive.')
  x.body += ' A fold changes the shape.'
  const notes = [x, y, z, other, inBoth]
  const before = JSON.stringify(notes)
  const picks = suggestions(x, notes, 'all')
  expect(picks[0].n).toBe(inBoth)
  expect(picks[0].mention).toBe('both')
  expect(picks.find((p) => p.n === y)).toMatchObject({ mention: 'from', cross: true })
  expect(picks.find((p) => p.n === z)).toMatchObject({ mention: 'to', topic: 'Geometry' })
  expect(excerpt(x, [y.title])).toMatchObject({ kind: 'Note', match: 'LOCAL symmetry' })
  expect(excerpt(z, [x.title])).toMatchObject({ kind: 'Source passage', match: 'Paper folding' })
  expect(clue(picks[0])).toBe('Mutual mentions')
  expect(visible(picks, 'mentions', '')).toHaveLength(3)
  expect(visible(picks, 'mentions', 'MINOR')).toHaveLength(0)
  expect(visible(picks, 'across', 'Physics').map((p) => p.n)).toEqual([y])
  expect(visible(picks, 'suggestions', 'axis').map((p) => p.n)).toEqual([z])
  expect(visible(picks, 'suggestions', 'mirror plane').map((p) => p.n)).toEqual([z])
  expect(JSON.stringify(notes)).toBe(before)
})
it('avoids fragments inside words, handles Unicode normalization and treats programming punctuation literally', () => {
  const x = make('Compilers', 'Cartography, C++ and cafe\u0301. 这是光合作用的例子。さくらの花。')
  const y = make('Art')
  const z = make('C++')
  const accent = make('Café')
  const cjk = { ...make('光合作用'), id: 'cjk' }
  const kana = { ...make('さくら'), id: 'kana' }
  const found = suggestions(x, [x, y, z, accent, cjk, kana], 'all')
  expect(found.find((p) => p.n === y)?.mention).toBeUndefined()
  for (const n of [z, accent, cjk, kana]) expect(found.find((p) => p.n === n)?.mention).toBe('from')
  expect(excerpt(x, ['café']).match).toBe('café')
  expect(excerpt(x, ['C++']).match).toBe('C++')
})
it('skips direct links in either direction, including wiki markup, and identifies a specific shared neighbor', () => {
  const a = make('Basins', 'Link [[Runoff]] and [[Tides]].')
  const b = make('Riverbed', '', [], ['Runoff', 'Tides'])
  const x = make('Runoff', '', [], ['Islands'])
  const y = make('Tides')
  const incoming = make('Erosion', 'See [[Basins]]')
  const notes = [a, b, x, y, incoming, make('Islands')]
  const candidates = suggestions(a, notes, 'all')
  expect(candidates.map((hit) => hit.n)).toEqual([b, notes.at(-1)])
  expect(candidates[0].via).toBe(y)
  expect(visible(candidates, 'path', '')).toEqual(candidates)
  expect(indexNotes(notes).edges).toHaveLength(6)
})

it('ranks shared distinctive words over ubiquitous filler and keeps arbitrary notes available', () => {
  const a = make('Sketch A', 'Observation, fulcrum and leverage.', ['Engineering'])
  const b = make('Diagram B', 'Observation and leverage.', ['Art'])
  const c = make('Model C', 'Observation fulcrum.')
  const many = Array.from({ length: 24 }, (_, i) => make('Draft ' + i, 'Observation and leverage.'))
  const notes = [a, b, c, ...many]
  const hits = suggestions(a, notes, 'all')
  expect(hits[0].n).toBe(c)
  expect(hits[0].shared).toEqual(['fulcrum'])
  expect(visible(hits, 'suggestions', '')).toHaveLength(1)
  expect(visible(hits, 'all', '')).toHaveLength(26)
  expect(visible(hits, 'across', '')).toHaveLength(1)
})
it('bounds scans while keeping longer text reachable through explicit search', () => {
  const a = make('Clockwork')
  const near = make(
    'Winding',
    'A short thought. '.repeat(16) +
      'Some clockwork is wound by hand. ' +
      'Other cases follow. '.repeat(20),
  )
  const far = make('Book', 'More '.repeat(Math.ceil(textLimit / 5)) + 'Clockwork')
  const picks = suggestions(a, [a, near, far], 'all')
  expect(visible(picks, 'mentions', '').map((x) => x.n)).toEqual([near])
  expect(visible(picks, 'all', 'clockwork').map((x) => x.n)).toEqual([near, far])
  expect(excerpt(far, [], 'CLOCKW').match).toBe('Clockw')
  const window = excerpt(near, [a.title], '', 98)
  expect(window.match).toBe('clockwork')
  expect(window.before.startsWith('…')).toBe(true)
  expect(window.after.endsWith('…')).toBe(true)
  expect(window.before.length + window.after.length + window.match.length).toBeLessThan(155)
})
it('finds a secondary passage and shows the citation that actually matched', () => {
  const anchor = make('Flood patterns')
  const candidate = make('Changing shorelines')
  const first = { bookId: 'book', page: 1, quote: 'At low tide.' }
  const second = { bookId: 'book', page: 40, quote: 'Watch for flood patterns in the estuary.' }
  candidate.source = first
  candidate.sources = [first, second]
  const options = suggestions(anchor, [anchor, candidate], 'all')
  expect(visible(options, 'mentions', 'estuary').map((x) => x.n)).toEqual([candidate])
  expect(excerpt(candidate, [anchor.title])).toMatchObject({ source: second, match: 'flood patterns' })
})

it('returns a late match among 10,000 different notes with the same choice in quick picks and discovery', () => {
  const start = make('Enclosed courtyard', 'Why does a wall affect shade?')
  const others = Array.from({ length: 9999 }, (_, i) =>
    make('Observation ' + i, 'Submitted on day ' + i + '.', ['Entry ' + (i % 50)]),
  )
  others[9997].body += ' There is an enclosed courtyard near the house.'
  const notes = [start, ...others]
  const pass = recommendationPass(start, notes, 'all')
  let step = pass.next(),
    count = 0
  while (!step.done) {
    count++
    step = pass.next()
  }
  expect(count).toBeGreaterThan(100)
  expect(step.value[0].n).toBe(others[9997])
  expect(suggestions(start, notes)[0].n).toBe(step.value[0].n)
}, 20000)
