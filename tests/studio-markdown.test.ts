import type { Nodes } from 'mdast'
import gfm from 'remark-gfm'
import parse from 'remark-parse'
import { unified } from 'unified'
import { expect, it } from 'vitest'
import { joinPassages } from '../src/passages'
import { blank } from '../src/seed'
import { studioMarkdown } from '../src/studio/markdown'
import { getBoard, newBoard, publish, toggleTrial } from '../src/studio/model'
import type { Board, Book, Library, Note, Source } from '../src/types'
import { deleteNote, saveNote } from '../src/versions'

const book: Book = {
  id: 'private-book',
  title: 'On water',
  author: 'A. Wells',
  format: 'pdf',
  page: 1,
  pages: 20,
  fraction: 0,
  updated: 1,
}
const epub = { ...book, id: 'private-epub', author: 'J. Jones', format: 'epub' as const }
const source: Source = { bookId: book.id, page: 4, quote: 'Dark water', start: 20, end: 30 }
const first: Note = {
  id: 'private-first',
  title: 'Ice cover',
  body: 'More heat is absorbed.',
  source,
  links: [],
  tags: [],
  created: 1,
  updated: 1,
}
const second = {
  ...first,
  id: 'private-second',
  body: 'Clouds change the rates.',
  source: { bookId: epub.id, page: 2, quote: 'Clouds matter.\r\nCheck the forecast.' },
}
const data: Library = { ...blank(), books: [book, epub], notes: [first, second] }

it('uses the live board writing verbatim and keeps attempts, published edits and other notes private', () => {
  const board = newBoard('Winter light')
  expect(studioMarkdown(data, board)).toBe('# Winter light\n')
  const adopted = toggleTrial({ ...toggleTrial(board), recall: 'My first synthesis.' })
  expect(studioMarkdown(data, adopted)).toBe('# Winter light\n\n## Synthesis\n\nMy first synthesis.\n')
  const published = publish(
    data,
    { ...board, draft: 'Old draft.' },
    { title: 'Essay', includeOutline: true },
  )
  const edited = saveNote(published.data, published.note, {
    ...published.note,
    body: 'An independent edit.',
  })
  const trial = { ...toggleTrial(getBoard(edited)!), recall: 'From memory.' }
  expect(() => studioMarkdown(edited, trial)).toThrow(/show sources/i)
  const draft = '    sample code\n\n**Try** this.  \nThen [[Compare]].\n\n[Read](https://example.test)'
  const current = { ...toggleTrial(trial), draft, recall: 'Another attempt.', last: 'Latest attempt.' }
  expect(studioMarkdown(edited, current)).toBe('# Winter light\n\n## Synthesis\n\n' + draft + '\n')
})

it('prints the exact page and character bounds of each excerpt in a joined source', () => {
  const joined = joinPassages([source, { ...source, page: 9, quote: 'Warmer', start: 0, end: 6 }])!
  const file = studioMarkdown(data, {
    ...newBoard('Weather'),
    items: [{ id: 'pin', lane: 'support', source: joined, title: '' }],
  })
  expect(file).toContain('PDF page 4 · characters 21–30 … PDF page 9 · characters 1–6')
  expect(file).toContain('> Dark water … Warmer')
  expect(file.match(/### Source /g)).toHaveLength(1)
})

it('traces identical note titles through the argument, evidence lanes, and exact book citations', () => {
  const board: Board = {
    ...newBoard('Ice and sunlight'),
    draft: 'Measure the change.',
    structure: {
      kind: 'train',
      premise: 'Consider both surfaces.',
      steps: [
        { noteId: second.id, reason: 'Check the sky.' },
        { noteId: first.id, level: 1, reason: 'Compare temperatures.\nRepeat after sunset.' },
      ],
    },
    items: [
      { id: 'q', lane: 'question', title: 'What changes at night?', memo: 'Set up a test.' },
      { id: 'c', lane: 'challenge', noteId: second.id, title: '', memo: 'Even in winter.' },
      { id: 'n', lane: 'support', noteId: first.id, title: '' },
      { id: 's', lane: 'support', source: { ...source, highlightId: 'private-mark' }, title: '' },
    ],
  }
  const before = structuredClone({ data, board })
  const file = studioMarkdown(data, board)
  expect(file).toBe(`# Ice and sunlight

Consider both surfaces.

## Synthesis

Measure the change.

## Structure note

1. Ice cover · [Note 1](#note-1) — Check the sky.
   - Ice cover · [Note 2](#note-2) — Compare temperatures.
     Repeat after sunset.

## Supports

- Ice cover · [Note 2](#note-2)
- On water · [Source 2](#source-2)

## Complicates

- Ice cover · [Note 1](#note-1) — Even in winter.

## Open questions

- What changes at night? — Set up a test.

## Notes

### Note 1

Ice cover · [Source 1](#source-1)

Clouds change the rates.

### Note 2

Ice cover · [Source 2](#source-2)

More heat is absorbed.

## Sources

### Source 1

J. Jones · On water · EPUB section 2

> Clouds matter.
> Check the forecast.

### Source 2

A. Wells · On water · PDF page 4 · characters 21–30

> Dark water
`)
  expect({ data, board }).toEqual(before)
})

it('keeps missing parents and comments in place without following a reused title or exporting deleted text', () => {
  const board: Board = {
    ...newBoard('Weather'),
    structure: {
      kind: 'hub',
      steps: [
        { noteId: first.id, reason: 'A missing parent.' },
        { noteId: 'gone', level: 1 },
      ],
    },
    items: [{ id: 'a', title: '', lane: 'challenge', noteId: first.id, memo: 'Verify the figures.' }],
  }
  const file = studioMarkdown(deleteNote(data, first.id), board)
  expect(file).toContain(
    '## Topic hub\n\n- **Note unavailable** · Ice cover — A missing parent.\n  - **Note unavailable**',
  )
  expect(file).toContain('## Complicates\n\n- **Note unavailable** · Ice cover — Verify the figures.')
  expect(file).not.toMatch(/private-|gone|## Notes|## Sources|Clouds|heat|Dark water/)
})

it('separates conflicting marks and repeated words, preserves a second direct source and labels a missing book', () => {
  const direct = { ...source, highlightId: 'private-1' }
  const rows = [
    direct,
    { ...direct, highlightId: 'private-2' },
    { ...source, start: 80, end: 90 },
    { ...source, start: 80, end: 90 },
    { bookId: 'private-deleted', page: 13, quote: 'Still visible.' },
    { bookId: epub.id, page: 9, quote: '', fraction: 0.81 },
  ]
  const board: Board = {
    ...newBoard('Citations'),
    items: rows.map((source, i) => ({
      id: 'private-pin-' + i,
      lane: 'support',
      title: '',
      noteId: i === 0 || i === 1 ? first.id : undefined,
      source,
    })),
  }
  const file = studioMarkdown(data, board)
  expect(file).toContain('Ice cover · [Note 1](#note-1) · [Source 2](#source-2)')
  expect(file.match(/### Source /g)).toHaveLength(5)
  expect(file.match(/> Dark water/g)).toHaveLength(3)
  expect(file).toContain('characters 81–90')
  expect(file).toContain('Book unavailable · page or section 13\n\n> Still visible.')
  expect(file).toContain('EPUB section 9 · 81% through')
  expect(file).not.toContain('private-')
})

it('keeps imported Markdown, HTML and bare links inert in titles, notes, comments and multi-line quotations', () => {
  const attack = [
    '![track](https://remote.test) [[Unexpected]] <img src=x>',
    '# New heading',
    '---',
    '1. Intruder',
    '    indented',
    '> Nested quote',
    '[x]: //remote.test',
    'www.remote.test HTTPS://remote.test a@remote.test <https://remote.test>',
    '```html',
    '`www.remote.test` ![[tracker]] <script>alert(1)</script> &lt;img&gt;',
    '```',
    'Ends here!',
  ].join('\r\n')
  const note = { ...first, title: attack, body: attack, source: { ...source, quote: attack } }
  const board: Board = {
    ...newBoard(attack),
    structure: { kind: 'hub', premise: attack, steps: [{ noteId: note.id, reason: attack }] },
    items: [{ id: 'i', lane: 'support', title: attack, memo: attack }],
  }
  const file = studioMarkdown(
    { ...data, books: [{ ...book, title: attack, author: attack }], notes: [note] },
    board,
  )
  expect(file).not.toMatch(/!\[|\[\[|<img|\r/)
  const root = unified().use(parse).use(gfm).parse(file)
  const nodes: Nodes[] = []
  function visit(node: Nodes) {
    nodes.push(node)
    if ('children' in node) node.children.forEach(visit)
  }
  visit(root)
  expect(nodes.filter((node) => node.type === 'link').map((node) => node.url)).toEqual([
    '#note-1',
    '#source-1',
  ])
  expect(nodes.filter((node) => node.type === 'heading')).toHaveLength(7)
  expect(nodes.filter((node) => node.type === 'blockquote')).toHaveLength(1)
  expect(nodes.filter((node) => node.type === 'list')).toHaveLength(2)
  expect(nodes.some((node) => /html|^code|image|definition|thematicBreak/i.test(node.type))).toBe(false)
  function visible(node: Nodes): string {
    if (node.type === 'text' || node.type === 'inlineCode') return node.value
    return 'children' in node ? node.children.map(visible).join('') : ''
  }
  expect(visible(nodes.find((node) => node.type === 'blockquote')!)).toBe(
    attack.replaceAll('\r\n', '\n'),
  )
})
