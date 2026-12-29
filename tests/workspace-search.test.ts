import { expect, it } from 'vitest'
import {
  prepareSearch,
  type Hit,
  type Scope,
  type SearchAction,
} from '../src/navigation/workspaceSearch'
import type { Board, Book, Highlight, Note } from '../src/types'
import type { Flashcard } from '../src/recall/types'
import { bookmarkSource } from '../src/reader/bookLog'
import { parseQuery, scopedQuery } from '../src/navigation/useWorkspaceSearch'
import { hasPair, mapHint } from '../src/maps/search'
import type { MapBoard } from '../src/maps/workspace'

const blank = { notes: [], cards: [], books: [], boards: [], highlights: [] }
const note = (i: number, title = 'Gyre ' + i, body = ''): Note => ({
  id: 'n' + i,
  created: i,
  updated: i,
  title,
  body,
  tags: [],
  links: [],
})
const book: Book = {
  id: 'b',
  title: 'Gyre handbook',
  author: 'Alicia Patel',
  shelves: ['Ocean systems'],
  format: 'pdf',
  page: 4,
  pages: 55,
  updated: 1,
  fraction: 0,
}
const mark: Highlight = { id: 'h', bookId: book.id, page: 12, quote: 'Gyre passage', color: 'rose' }
const card: Flashcard = {
  id: 'c',
  noteId: 'n0',
  front: 'Gyre question',
  back: 'Friction at depth',
  deck: 'Currents',
  created: 0,
  updated: 0,
  due: 1,
  figure: {
    id: 'fig-map',
    width: 45,
    height: 90,
    masks: [],
    description: 'Coriolis arrows',
    cue: 'Northward wake',
  },
  source: { bookId: book.id, page: 8, quote: 'A boundary current' },
}
const board: Board = {
  id: 's',
  title: 'Gyre research',
  draft: 'The warming surface',
  created: 0,
  updated: 0,
  items: [
    { id: 'i', lane: 'support', noteId: 'n0', title: '', memo: 'Observe seasonal differences' },
    {
      id: 'j',
      lane: 'question',
      title: '',
      source: { bookId: book.id, page: 13, quote: 'An unusual coastline' },
    },
  ],
}
const actions = [{ label: 'Atlas settings' }, { label: 'Mind map', aliases: ['Atlas', 'Open map'] }]
const data = {
  notes: [
    {
      ...note(0, 'Wind at sea', 'A gentle curl'),
      question: 'What happens in autumn?',
      tags: ['Geography'],
      descriptions: [{ to: 'n1', label: 'affects', reason: 'Westerlies drive this motion' }],
    },
    note(1),
  ],
  books: [book],
  cards: [card],
  boards: [board],
  highlights: [mark, { ...mark, id: 'second', page: 53 }, { ...mark, id: 'missing', bookId: 'absent' }],
}

function finish(g: Generator<void, Hit[]>) {
  let step = g.next()
  while (!step.done) step = g.next()
  return step.value
}
const ids = (hits: Hit[]) =>
  hits.map((hit) => {
    if (hit.kind === 'action') return 'a' + hit.index
    if (hit.kind === 'bookmark') return [hit.book.id, hit.item.page, hit.item.fraction].join('/')
    return hit.item.id
  })

it('keeps tiny searches synchronous, resolves exact aliases first and allows explicit type selection', () => {
  const find = prepareSearch({ ...blank, notes: [note(0, 'Atlas'), note(1, 'Atlas of the coast')] })
  const first = find('all', '  ATLAS ', actions).next()
  expect(first.done).toBe(true)
  expect(ids(first.value!)).toEqual(['a1', 'n0', 'n1', 'a0'])
  expect(ids(finish(find('note', 'ATLAS', actions)))).toEqual(['n0', 'n1'])
  expect(ids(finish(find('action', 'atlas', actions)))).toEqual(['a1', 'a0'])
  expect(ids(finish(find('action', '', actions)))).toEqual(['a0', 'a1'])
  expect(ids(finish(find('note', ' ', actions)))).toEqual(['n1', 'n0'])
})

it('ranks exact, prefix and contiguous titles, then context and prose with stable ties', () => {
  const notes = [
    note(0, 'Ocean heat'),
    note(1, 'Ocean heat transport'),
    note(2, 'North ocean heat'),
    note(3, 'Heat in the ocean'),
    { ...note(4, 'Flux'), tags: ['ocean heat'] },
    { ...note(5, 'Ocean'), tags: ['heat'] },
    note(6, 'Response', 'Ocean heat'),
    note(7, 'Context', 'Oceanic stored heat'),
    note(8, 'Other', 'Ocean heat'),
  ]
  const before = notes.slice()
  const find = prepareSearch({ ...blank, notes })
  expect(ids(finish(find('all', '  OCEAN\t heat\n', [])))).toEqual([
    'n0',
    'n1',
    'n2',
    'n3',
    'n4',
    'n5',
    'n8',
    'n6',
    'n7',
  ])
  expect(notes).toEqual(before)
})

it('uses meaningful fields, linked titles, saved quotes, aliases and each visible board memo', () => {
  const find = prepareSearch(data)
  for (const [scope, term, expected] of [
    ['note', 'geography autumn', 'n0'],
    ['note', 'curl westerlies', 'n0'],
    ['note', 'affects sea', 'n0'],
    ['card', 'northward currents', 'c'],
    ['card', 'arrows friction', 'c'],
    ['card', 'wind boundary', 'c'],
    ['book', 'PATEL  gyre', 'b'],
    ['book', 'ocean systems pdf', 'b'],
    ['board', 'seasonal warming', 's'],
    ['board', 'coastline wind', 's'],
    ['action', 'map open', 'a1'],
  ] as const)
    expect(ids(finish(find(scope, term, actions)))).toEqual([expected])
  const highlights = finish(find('highlight', 'rose patel passage', actions))
  expect(highlights).toEqual([
    { kind: 'highlight', item: mark, book },
    { kind: 'highlight', item: data.highlights[1], book },
  ])
  expect(ids(finish(find('highlight', '', actions)))).toEqual(['h', 'second'])
})

it('finds distinct bookmark names in All and combines book details only in Bookmarks', () => {
  const place = { page: 3, fraction: 0.2578125, label: 'Test the south buoy' }
  const books: Book[] = [
    { ...book, bookmarks: [place, { ...place, fraction: 0.7 }] },
    {
      ...book,
      id: 'winter',
      title: 'Winter field notes',
      format: 'epub',
      shelves: ['Ocean systems', 'Expeditions'],
      bookmarks: [{ ...place, fraction: 0, label: 'South buoy' }],
    },
  ]
  const find = prepareSearch({ ...blank, books })
  const search = (scope: Scope, query: string) => ids(finish(find(scope, query, [])))
  expect(search('all', 'south BUOY')).toEqual(['winter/3/0', 'b/3/0.2578125', 'b/3/0.7'])
  expect(search('all', 'ocean systems')).toEqual(['b', 'winter'])
  expect(search('all', 'winter buoy')).toEqual([])
  expect(search('book', 'buoy')).toEqual([])
  expect(search('bookmark', '')).toEqual(['b/3/0.2578125', 'b/3/0.7', 'winter/3/0'])
  expect(search('bookmark', 'expeditions')).toEqual(['winter/3/0'])
  expect(search('bookmark', 'buoy ocean notes patel EPUB')).toEqual(['winter/3/0'])
  expect(search('bookmark', 'test pdf')).toEqual(['b/3/0.2578125', 'b/3/0.7'])
  expect(bookmarkSource(book.id, place)).toEqual({
    bookId: 'b',
    page: 3,
    fraction: 0.2578125,
    quote: '',
  })
})

it('yields through sparse libraries and large bookmark lists without reading labels for an empty query', () => {
  let bookReads = 0
  let labels = 0
  const places = Array.from({ length: 2500 }, (_, i) => ({
    page: 1,
    fraction: i / 2500,
    get label() {
      labels++
      return 'Place ' + i
    },
  }))
  const books = Array.from({ length: 500 }, (_, i) => ({
    ...book,
    id: 'b' + i,
    get bookmarks() {
      bookReads++
      return i === 499 ? places : undefined
    },
  }))
  const find = prepareSearch({ ...blank, books })
  expect(finish(find('book', 'gyre', []))).toHaveLength(500)
  expect(bookReads).toBe(0)
  const browse = find('bookmark', '', [])
  expect(browse.next().done).toBe(false)
  expect(bookReads).toBeLessThan(500)
  expect(finish(browse)).toHaveLength(2500)
  expect(labels).toBe(0)
  const interrupted = find('bookmark', 'place', [])
  while (!labels && !interrupted.next().done) {}
  expect(labels).toBeGreaterThan(0)
  expect(labels).toBeLessThan(2500)
  interrupted.return([])
  const hits = finish(find('bookmark', 'place 2499', []))
  expect(hits).toHaveLength(1)
  expect(hits[0]).toMatchObject({ kind: 'bookmark', item: { fraction: 2499 / 2500 } })
})

it('never reads hidden board material or returns it in a result', () => {
  const hidden = { ...board, id: 'private', hidden: true, first: 'secret', recall: 'answer' }
  Object.defineProperties(hidden, {
    draft: {
      get() {
        throw Error('draft accessed')
      },
    },
    items: {
      get() {
        throw Error('evidence accessed')
      },
    },
  })
  const find = prepareSearch({ ...data, boards: [hidden] })
  for (const query of ['warming', 'seasonal', 'secret', 'answer', 'wind'])
    expect(finish(find('board', query, []))).toHaveLength(0)
  const result = finish(find('board', 'gyre', []))
  expect(ids(result)).toEqual(['private'])
  expect(JSON.stringify(result)).not.toMatch(/secret|answer|seasonal|warming/)
})

const train: MapBoard = {
  ...board,
  id: 'train',
  title: 'Heat transport',
  structure: {
    kind: 'train',
    premise: 'How does thermal forcing change with depth?',
    steps: [
      { noteId: 'n0', reason: 'The puzzle near the surface.' },
      { noteId: 'n1', reason: 'Solve the puzzle below the mixed layer.' },
      { noteId: 'lost', reason: 'Why a current can reverse.' },
    ],
  },
}

it('recognizes map aliases, keeps ordinary boards searchable and distinguishes Studio-only hits', () => {
  expect(parseQuery(' MAPS:  ocean')).toEqual({ scope: 'map', term: 'ocean' })
  expect(parseQuery('map:')).toEqual({ scope: 'map', term: '' })
  expect(parseQuery(scopedQuery('all', 'map: west'))).toEqual({ scope: 'all', term: 'map: west' })
  const find = prepareSearch({ ...data, boards: [board, train] })
  expect(ids(finish(find('board', '', [])))).toEqual(['s', 'train'])
  expect(finish(find('map', '', []))).toEqual([{ kind: 'board', item: train }])
  expect(finish(find('map', 'heat transport', []))).toEqual([{ kind: 'board', item: train }])
  expect(finish(find('board', 'seasonal', []))).toEqual([
    { kind: 'board', item: board },
    { kind: 'board', item: train, studio: true },
  ])
  expect(finish(find('map', 'seasonal', []))).toEqual([])
  expect(finish(find('map', 'the warming surface', []))).toEqual([])
  for (const scope of ['map', 'board', 'all'] as const) {
    expect(finish(find(scope, 'thermal forcing', []))).toMatchObject([
      { item: { id: 'train' }, match: { field: 'premise', memberId: undefined } },
    ])
    expect(finish(find(scope, 'puzzle below', []))).toMatchObject([
      { item: { id: 'train' }, match: { field: 'reason', memberId: 'n1' } },
    ])
    const hits = finish(find(scope, 'Wind at sea', []))
    expect(hits.find((h) => h.kind === 'board' && h.item.id === 'train')).toMatchObject({
      match: { field: 'member', memberId: 'n0', excerpt: 'Wind at sea' },
    })
  }
  expect(finish(find('map', 'geography', []))).toMatchObject([
    { match: { field: 'topic', memberId: 'n0' } },
  ])
  expect(finish(find('map', 'reverse', []))).toMatchObject([
    { match: { field: 'reason', memberId: 'lost' } },
  ])
  expect(hasPair(train, data.notes)).toBe(true)
  expect(hasPair(train, [data.notes[0]])).toBe(false)
  expect(hasPair({ ...train, hidden: true }, data.notes)).toBe(false)
})

it('retargets a refined query without mutating the first hit, and only uses live titles', () => {
  const find = prepareSearch({ ...data, boards: [train] })
  const first = finish(find('map', 'puzzle', []))
  expect(finish(find('map', 'puzzle below', []))).toMatchObject([
    { match: { field: 'reason', memberId: 'n1' } },
  ])
  expect(first).toMatchObject([{ match: { field: 'reason', memberId: 'n0' } }])
  const changed = prepareSearch({ ...blank, boards: [train], notes: [note(0, 'New title')] })
  expect(finish(changed('map', 'Wind at sea', []))).toEqual([])
  expect(finish(changed('map', 'Gyre 1', []))).toEqual([])
  expect(finish(changed('map', 'heat title', []))).toMatchObject([
    { match: { field: 'member', memberId: 'n0' } },
  ])
})

it('leaves unrelated members unread and resumes a cancelled live-title lookup', () => {
  let reads = 0
  const notes = Array.from({ length: 980 }, (_, i) => ({
    ...note(i, i === 950 ? 'Tail current' : 'Upstream'),
    get id() {
      reads++
      return 'n' + i
    },
  }))
  const hub: MapBoard = {
    ...train,
    structure: {
      kind: 'hub',
      premise: 'Two rivers' + '\n '.repeat(120) + 'meet at an estuary',
      steps: [{ noteId: 'n950' }, { noteId: 'n979' }],
    },
  }
  const find = prepareSearch({ ...blank, notes, boards: [hub] })
  expect(ids(finish(find('map', hub.title, [])))).toEqual([hub.id])
  expect(finish(find('map', 'estuary', []))).toMatchObject([
    { match: { field: 'premise', excerpt: expect.stringContaining('estuary') } },
  ])
  expect(reads).toBe(0)
  const first = find('map', 'Tail', [])
  expect(first.next().done).toBe(false)
  expect(reads).toBeGreaterThan(0)
  expect(reads).toBeLessThan(950)
  first.return([])
  expect(finish(find('map', 'Tail current', []))).toMatchObject([
    { match: { field: 'member', memberId: 'n950' } },
  ])
  expect(reads).toBe(951)
})

it('exposes only a public title during blind recall, including to the map index', () => {
  const hidden: MapBoard = {
    ...train,
    hidden: true,
    first: 'saved response',
    recall: 'private answer',
    structure: {
      kind: 'train',
      get premise(): never {
        throw Error('premise read')
      },
      get steps(): never {
        throw Error('steps read')
      },
    },
  }
  const find = prepareSearch({ ...blank, boards: [hidden] })
  for (const scope of ['map', 'board', 'all'] as const) {
    for (const term of ['saved', 'private', 'warming', 'puzzle', 'thermal'])
      expect(finish(find(scope, term, []))).toEqual([])
    expect(finish(find(scope, 'heat', []))).toEqual([
      {
        kind: 'board',
        item: {
          id: 'train',
          title: train.title,
          hidden: true,
          created: 0,
          updated: 0,
          draft: '',
          items: [],
        },
      },
    ])
  }
})

it('yields on sparse boards and short steps, and can cancel a partially resolved map', () => {
  let reads = 0
  const steps = Array.from({ length: 500 }, (_, i) => ({
    noteId: 'step-' + i,
    get reason() {
      reads++
      return i === 499 ? 'A calm sea. '.repeat(140) + 'Lateral ﬂow.' : 'Calm.'
    },
  }))
  const hub: MapBoard = { ...train, structure: { kind: 'hub', steps } }
  const boards = Array.from({ length: 450 }, (_, i) => ({ ...board, id: 'other-' + i }))
  const find = prepareSearch({ ...blank, boards: [...boards, hub] })
  const slow = find('map', 'lateral', [])
  expect(slow.next().done).toBe(false)
  expect(reads).toBe(0)
  while (!reads && !slow.next().done) {}
  expect(reads).toBeGreaterThan(0)
  expect(reads).toBeLessThan(500)
  slow.return([])
  const [result] = finish(find('map', 'lateral FLOW', []))
  if (result.kind !== 'board' || !result.match) throw Error('Missing map')
  expect(result.match.memberId).toBe('step-499')
  expect(mapHint(result.match)).toMatch(/^Why here · ….*Lateral ﬂow\./)
  expect(result.match.excerpt.length).toBeLessThan(125)
})

it('keeps a requested action, author, answer and board draft visible among 101 matching bodies', () => {
  const find = prepareSearch({
    ...blank,
    notes: Array.from({ length: 101 }, (_, i) => note(i, 'Observation ' + i, 'Ready for review')),
    books: [{ ...book, author: 'Review' }],
    cards: [{ ...card, back: 'Check on the next review' }],
    boards: [{ ...board, draft: 'Review the evidence' }],
  })
  const commands = [{ label: 'Start studying', aliases: ['Review'] }]
  const hits = finish(find('all', 'review', commands))
  expect(hits).toHaveLength(105)
  expect(ids(hits.slice(0, 5))).toEqual(['a0', 'b', 'n100', 'c', 's'])
})

it('keeps all results, rotates equally ranked kinds and finds late exact matches beyond the first page', () => {
  const notes = Array.from({ length: 2500 }, (_, i) => note(i))
  const find = prepareSearch({ ...data, notes })
  const commands = [{ label: 'Gyre action' }]
  const scan = find('all', 'gyre', commands)
  expect(scan.next().done).toBe(false)
  const results = finish(scan)
  expect(results.length).toBe(notes.length + 6)
  expect(ids(results.slice(0, 6))).toEqual(['n2499', 'c', 'b', 'h', 's', 'a0'])
  expect(ids(results).at(-1)).toBe('n0')
  expect(ids(finish(find('all', 'gyre 0', commands)))[0]).toBe('n0')
})

it('yields inside long fields and matches across page-sized boundaries without joining separate fields', () => {
  const size = 16 * 1024
  const notes = [
    note(1, 'One', 'x'.repeat(4 * size - 3) + 'Coastline'),
    note(2, 'Two', 'x'.repeat(size - 1) + '🌍 wind'),
    note(3, 'Three', 'coast' + ' '.repeat(6 * size) + 'wind'),
    note(4, 'Coast', 'line'),
    note(5, 'Five', 'A ﬂow in the Cafe\u0301'),
    note(6, 'Six', 'x'.repeat(size - 1) + 'e\u0301toile'),
  ]
  const find = prepareSearch({ ...blank, notes })
  const first = find('note', 'coastline', [])
  expect(first.next().done).toBe(false)
  expect(ids(finish(first))).toEqual(['n1'])
  expect(ids(finish(find('note', '🌍 wind', [])))).toEqual(['n2'])
  expect(ids(finish(find('note', 'coast wind', [])))).toEqual(['n3'])
  expect(ids(finish(find('note', 'FLOW café', [])))).toEqual(['n5'])
  expect(ids(finish(find('note', 'ÉTOILE', [])))).toEqual(['n6'])
})

it('agrees with fresh scans across edits, term extensions, scope changes, cancellation and reordered commands', () => {
  const notes = Array.from({ length: 120 }, (_, i) =>
    note(i, i % 2 ? 'Coastal wind' : 'Wind direction', i % 3 ? 'northern coast' : 'southern ocean'),
  )
  const source = { ...data, notes }
  const find = prepareSearch(source)
  const cases: [Scope, string, SearchAction[]?][] = [
    ['all', 'w'],
    ['all', 'wi'],
    ['all', 'wind', [{ label: 'Wind' }]],
    ['all', 'wind', [{ label: 'Ocean' }, { label: 'Wind' }]],
    ['all', 'wind wind'],
    ['all', 'wind wind north'],
    ['all', 'wind south'],
    ['all', 'wind'],
    ['note', 'wind'],
    ['book', 'wind'],
    ['all', 'wind'],
    ['action', 'wind'],
    ['card', 'wind'],
    ['all', 'g'],
    ['all', 'gyr'],
    ['all', 'gr'],
    ['all', 'gyre'],
    ['all', 'gyre patel'],
    ['all', 'typo'],
    ['all', 'typo extended', [{ label: 'Typo extended' }]],
    ['highlight', ''],
    ['all', 'coastal'],
  ]
  for (const [scope, term, commands = actions] of cases) {
    const actual = finish(find(scope, term, commands))
    const fresh = finish(prepareSearch(source)(scope, term, commands))
    expect(ids(actual)).toEqual(ids(fresh))
  }
  const cancelled = find('note', 'ocean', [])
  expect(cancelled.next().done).toBe(false)
  cancelled.return([])
  const resumed = finish(find('note', 'ocean south', []))
  expect(resumed).toHaveLength(40)
  expect(ids(resumed)).toEqual(ids(finish(prepareSearch(source)('note', 'ocean south', []))))
})

it('does no eager collection work and skips lookups behind a stronger match', () => {
  const touched = new Set<string>()
  const find = prepareSearch(
    new Proxy(data, {
      get(target, key, receiver) {
        touched.add(String(key))
        return Reflect.get(target, key, receiver)
      },
    }),
  )
  expect(ids(finish(find('action', 'Atlas', actions)))).toEqual(['a1', 'a0'])
  expect(touched.size).toBe(0)
  expect(ids(finish(find('book', 'Patel', [])))).toEqual(['b'])
  expect([...touched]).toEqual(['books'])
  touched.clear()
  for (const query of ['', 'Gyre question', 'Currents']) {
    expect(ids(finish(find('card', query, [])))).toEqual(['c'])
  }
  expect([...touched]).toEqual(['cards'])
})

it('indexes only the needed prefix of a related collection and resumes correctly after cancellation', () => {
  let reads = 0
  const notes = Array.from({ length: 1100 }, (_, i) => ({
    ...note(i, i === 950 ? 'Salt current' : 'Water'),
    get id() {
      reads++
      return 'n' + i
    },
  }))
  const find = prepareSearch({ ...blank, notes, cards: [{ ...card, noteId: 'n950' }] })
  const first = find('card', 'salt', [])
  expect(first.next().done).toBe(false)
  expect(reads).toBeGreaterThan(0)
  expect(reads).toBeLessThan(950)
  first.return([])
  expect(ids(finish(find('card', 'salt current', [])))).toEqual(['c'])
  expect(reads).toBe(951)
  expect(ids(finish(find('card', 'salt', [])))).toEqual(['c'])
  expect(reads).toBe(951)

  const books = Array.from({ length: 1100 }, (_, i) => ({ ...book, id: 'b' + i }))
  const related = prepareSearch({ ...blank, books, highlights: [{ ...mark, bookId: 'b1040' }] })
  const lookup = related('highlight', '', [])
  expect(lookup.next().done).toBe(false)
  expect(finish(lookup)).toEqual([
    { kind: 'highlight', item: { ...mark, bookId: 'b1040' }, book: books[1040] },
  ])
  const orphans = Array.from({ length: 400 }, (_, i) => ({ ...mark, id: 'h' + i }))
  const missing = prepareSearch({ ...blank, highlights: orphans })('highlight', '', [])
  expect(missing.next().done).toBe(false)
  expect(finish(missing)).toEqual([])
})

it('orders only hits, yields during broad sorting and reuses only complete, stable recency order', () => {
  let reads = 0
  const updated = (i: number) => (i * 239) % 127
  const notes = Array.from({ length: 2501 }, (_, i) => ({
    ...note(i),
    get updated() {
      reads++
      return updated(i)
    },
  }))
  const expected = notes
    .slice()
    .sort((a, b) => b.updated - a.updated)
    .map((n) => n.id)
  reads = 0
  const find = prepareSearch({ ...blank, notes })
  const absent = find('all', 'uncommon', [])
  expect(absent.next().done).toBe(false)
  expect(finish(absent)).toEqual([])
  expect(reads).toBe(0)

  const discarded = find('note', '', [])
  let step = discarded.next()
  while (!step.done && !reads) step = discarded.next()
  expect(reads).toBeGreaterThan(0)
  expect(step.done).toBe(false)
  discarded.return([])
  const overlapping = find('note', 'gyre', [])
  expect(overlapping.next().done).toBe(false)
  expect(ids(finish(find('note', '', [])))).toEqual(expected)
  expect(ids(finish(overlapping))).toEqual(expected)
  const completed = reads
  expect(ids(finish(find('note', '', [])))).toEqual(expected)
  expect(reads).toBe(completed)
  expect(notes[0].id).toBe('n0')

  const ties = notes.map((item) => ({ ...item, updated: 1 }))
  const tied = prepareSearch({ ...blank, notes: ties })
  expect(ids(finish(tied('note', '', [])))).toEqual(ties.map((item) => item.id))
})
