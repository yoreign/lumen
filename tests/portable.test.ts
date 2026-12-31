import { it, expect } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { blank, seed } from '../src/seed'
import { notesArchive, readMarkdown } from '../src/markdown'
import { branches, shortestPath } from '../src/layout'
import { suggestions, graph, related, rename, wiki } from '../src/links'
import type { Library, Note } from '../src/types'

function idea(id: string, title: string, body = ''): Note {
  return { id, title, body, tags: [], links: [], created: 1, updated: 1 }
}

async function vault(data: Library) {
  const files = unzipSync(new Uint8Array(await notesArchive(data).arrayBuffer()))
  return Object.entries(files).map(
    ([path, bytes]) => new File([new Uint8Array(bytes)], path.split('/')[1]),
  )
}

it('round trips notes, tags, citations and manually linked notes via Markdown', async () => {
  const { data } = seed()
  const result = await readMarkdown(await vault(data), [])
  expect(result.notes).toHaveLength(data.notes.length)
  expect(result.notes[0].tags).toEqual(['memory'])
  expect(result.notes[0].body).toContain('The Art of Memory')
  expect(result.notes[0].body).not.toContain('## Linked notes')
  expect(result.notes[0].links).toEqual(
    data.notes[0].links.map((id) => result.notes[data.notes.findIndex((n) => n.id === id)].id),
  )
  expect(result.notes[0].descriptions?.[0]).toEqual({
    ...data.notes[0].descriptions![0],
    to: result.notes[1].id,
  })
  expect(related(result.notes[0], result.notes).map((n) => n.title)).toEqual(
    related(data.notes[0], data.notes).map((n) => n.title),
  )
  const dup = await readMarkdown([new File(['Body'], 'feedback loops.MD')], data.notes)
  expect(dup.skipped).toBe(1)
})

it('retains capture roles and filing across Markdown transfers without trusting unfamiliar fields', async () => {
  const { data } = seed()
  data.notes = [
    { ...idea('a', 'In passing', 'Think about this'), role: 'fleeting' },
    {
      ...idea('b', 'On reading', 'Precise context'),
      role: 'reference',
      filed: true,
      question: 'Where?',
    },
    idea('c', 'Old idea', 'A main note'),
  ]
  const files = await vault(data)
  const { notes } = await readMarkdown(files, [])
  expect(notes[0]).toMatchObject({ role: 'fleeting', body: 'Think about this' })
  expect(notes[0].filed).toBeUndefined()
  expect(notes[1]).toMatchObject({
    role: 'reference',
    filed: true,
    question: 'Where?',
    body: 'Precise context',
  })
  expect(notes[2].role).toBeUndefined()
  const edited = (await files[1].text()).replace('lumen-role: reference', 'lumen-role: external')
  const unknown = (await readMarkdown([new File([edited], 'Unknown.md')], [])).notes[0]
  expect(unknown.body).toContain('lumen-role: external')
  expect(unknown.role).toBeUndefined()
})

it('keeps manual links distinct from labeled inline links across repeated transfers', async () => {
  const first = idea('a', 'Cause', 'See [[A:B]].')
  const second = idea('b', 'A:B')
  const third = idea('c', 'A?B')
  const why = 'Line one.\nLine two — including [[Ghost]] and \\[x\\].'
  first.links = ['c']
  first.descriptions = [
    { to: 'b', label: 'supports', reason: why },
    { to: 'c', label: 'requires' },
  ]
  second.links = ['a']
  second.descriptions = [{ to: 'a', label: 'can follow' }]
  let notes = [first, second, third, idea('ghost', 'Ghost')]
  for (let turns = 0; turns < 3; turns++) {
    const files = await vault({ ...blank(), notes })
    const file = await files[0].text()
    expect(file.match(/## Linked notes/g)).toHaveLength(1)
    expect(file.match(/## Why these notes connect/g)).toHaveLength(1)
    expect(file.match(/lumen-links-v1:/g)).toHaveLength(1)
    expect(file).toContain('supports [[A-B]] — Line one.\n  Line two')
    notes = (await readMarkdown(files, [])).notes
    const [a, b, c] = notes
    expect(a.body).toBe('See [[A-B]].')
    expect(a.links).toEqual([c.id])
    expect(a.descriptions).toEqual([
      { to: b.id, label: 'supports', reason: why },
      { to: c.id, label: 'requires' },
    ])
    expect(b.links).toEqual([a.id])
    expect(b.descriptions).toEqual([{ to: a.id, label: 'can follow' }])
    expect(related(a, notes)).toEqual([b, c])
  }
})

it('keeps plain bracketed text in quotations, titles and explanations out of the graph', async () => {
  const { data } = seed()
  const a = idea('a', 'Citation', 'Compare [[Target]].')
  const b = idea('b', 'Target')
  const c = idea('c', 'Ghost')
  data.books[0].title = 'An author [[Ghost]]'
  a.source = {
    bookId: data.books[0].id,
    page: 2,
    quote: 'First line.\r\n[[Ghost]] ![x](https://example.com) <img>',
  }
  a.tags = ['[[Ghost]]', '"quoted" \\[[Ghost]]']
  a.descriptions = [
    {
      to: 'b',
      label: 'not [[Ghost]]',
      reason: 'A [[Ghost]] is a label. ![x](https://example.com) <img>',
    },
  ]
  const files = await vault({ ...data, notes: [a, b, c] })
  const text = await files[0].text()
  expect(text).not.toMatch(/!\[|<img>/)
  expect([...text.matchAll(wiki)].map((m) => m[1])).toEqual(['Target', 'Target'])
  const { notes } = await readMarkdown(files, [])
  expect(notes[0].tags).toEqual(['[[ghost]]', '"quoted" \\[[ghost]]'])
  expect(notes[0].body).toContain('> First line.\n> &#91;&#91;Ghost&#93;&#93;')
  expect(notes[0].body).not.toMatch(/!\[|<img>/)
  expect(notes[0].descriptions?.[0]).toEqual({ ...a.descriptions[0], to: notes[1].id })
  expect(related(notes[0], notes)).toEqual([notes[1]])
  expect(notes[1].body).toBe('')
})

it('matches existing titles once and leaves missing targets readable without creating new notes', async () => {
  const a = idea('a', 'Origin')
  a.links = ['b', 'c']
  a.descriptions = [
    { to: 'b', label: 'rests on' },
    { to: 'c', label: 'uses', reason: 'Needed later.' },
  ]
  const files = await vault({ ...blank(), notes: [a, idea('b', 'Base'), idea('c', 'Missing')] })
  const existing = idea('old', 'BASE', 'Do not replace this text.')
  const { notes, skipped } = await readMarkdown(files.slice(0, 2), [existing])
  expect(skipped).toBe(1)
  expect(notes).toHaveLength(1)
  expect(notes[0].links).toEqual(['old'])
  expect(notes[0].descriptions).toEqual([{ to: 'old', label: 'rests on' }])
  expect(notes[0].body).toContain('uses [[Missing]] — Needed later.')
  expect(notes[0].body).not.toContain('[[Base]]')
  expect(existing.body).toBe('Do not replace this text.')
})

it('keeps hand-edited sections and unfamiliar headers as Markdown', async () => {
  const a = idea('a', 'Source', 'Original paragraph.')
  a.links = ['b']
  a.descriptions = [{ to: 'b', label: 'compares', reason: 'Check this first.' }]
  const [file, b] = await vault({ ...blank(), notes: [a, idea('b', 'Target')] })
  const original = await file.text()
  const read = async (text: string) =>
    (await readMarkdown([new File([text], file.name), b], [])).notes[0]
  const bodyEdit = await read(
    original.replace('Original paragraph.', 'My own words.').replaceAll('\n', '\r\n'),
  )
  expect(bodyEdit.body).toBe('My own words.')
  expect(bodyEdit.descriptions?.[0].label).toBe('compares')
  const edited = await read(original.replace('— Check this first.', '— A revised explanation.'))
  expect(edited.body).toContain('compares [[Target]] — A revised explanation.')
  expect(edited.links).toEqual([])
  expect(edited.descriptions).toBeUndefined()
  const extra = await read(original + '\nA thought after the lists.')
  expect(extra.body).toContain('A thought after the lists.')
  const foreign = '---\ntitle: Other\ncustom: true\n---\n## Linked notes\n\n- [[Target]]'
  expect((await read(foreign)).body).toBe(foreign)
  const invalid = original.replace(/^lumen-links-v1:.*$/m, 'lumen-links-v1: {"manual":false}')
  expect((await read(invalid)).body).toBe(invalid.trim())
})

it('keeps Markdown input limits and rejects malformed UTF-8', async () => {
  const large = new File([new Uint8Array(1024 * 1024)], 'Large.md')
  await expect(readMarkdown([new File([large, 'x'], large.name)], [])).rejects.toThrow(/1 MiB/)
  await expect(readMarkdown(Array(25).fill(large), [])).rejects.toThrow(/24 MiB/)
  await expect(readMarkdown(Array(2001).fill(new File([], 'a.md')), [])).rejects.toThrow(/2,000/)
  await expect(readMarkdown([new File([new Uint8Array([0xff])], 'Bad.md')], [])).rejects.toThrow(/UTF-8/)
  await expect(readMarkdown([new File([], 'Vault.zip')], [])).rejects.toThrow(/Unzip/)
})

it('makes safe distinct paths and updates exported references', async () => {
  const { data } = seed()
  const notes = data.notes.slice(0, 4)
  ;['/A', '?A', '..', 'NUL'].forEach((t, i) => (notes[i].title = t))
  const compressed = notesArchive({ ...data, notes })
  const files = unzipSync(new Uint8Array(await compressed.arrayBuffer()))
  expect(Object.keys(files)).toEqual(['Notes/-A.md', 'Notes/-A-2.md', 'Notes/Note.md', 'Notes/_NUL.md'])
  expect(strFromU8(files['Notes/-A.md'])).toContain('[[-A-2]]')
})
it('cycles, wiki link renames and shortest paths use unique identifiers', () => {
  const { data } = seed()
  const [a, b, c] = data.notes
  const notes = [
    { ...a, links: [b.id] },
    { ...b, links: [], body: 'Learn [[' + c.title + ']]' },
    { ...c, links: [] },
  ]
  const changed = rename(notes, notes[2], { ...notes[2], title: 'New cues' })
  expect(changed[1].body).toContain('[[New cues]]')
  expect(shortestPath(changed, a.id, c.id)).toEqual([a.id, b.id, c.id])
  expect(graph(changed)).toHaveLength(2)
  expect(suggestions(changed[1], changed)).toEqual([])
  const outline = branches(data.notes, a.id)
  expect(Object.keys(outline.points).length).toBe(outline.edges.length + 1)
  expect(new Set(Object.values(outline.points).map((p) => p.x + ',' + p.y)).size).toBe(
    Object.keys(outline.points).length,
  )
})
it('preserves input order and first occurrence through parallel Markdown batches', async () => {
  const files = Array.from(
    { length: 43 },
    (_, i) => new File(['# Topic ' + i + '\n\nBody ' + i], 'Topic ' + i + '.md'),
  )
  const progress: number[] = []
  const { notes, skipped } = await readMarkdown(
    [...files, new File(['Different'], 'TOPIC 5.md')],
    [],
    (n) => progress.push(n),
  )
  expect(skipped).toBe(1)
  expect(progress.length).toBeGreaterThan(1)
  expect(progress.at(-1)).toBe(44)
  expect(notes.map((n) => n.body)).toEqual(files.map((_, i) => 'Body ' + i))
})

it('carries recall questions as metadata without adding a link or putting the prompt in the answer', async () => {
  const data = blank()
  const note = idea('a', 'A useful question', 'Because of a delay.')
  const question = 'What if [[Timing]] changes?\n\nGive an example of “more” < “less”.'
  note.question = question
  const other = idea('b', 'Timing')
  data.notes = [note, other]
  const files = await vault(data)
  expect(await files[0].text()).not.toContain('[[Timing]]')
  const { notes } = await readMarkdown(files, [])
  expect(notes[0].question).toBe(question)
  expect(notes[0].body).not.toContain('What if')
  expect(notes[0].body).toContain(note.body)
  expect(related(notes[0], notes)).toEqual([])
  expect(notes[1].question).toBeUndefined()
})

it('exports one ordered reference notebook per book, every selected source and no deleted passages or internal IDs', async () => {
  const data = blank()
  const book = {
    id: 'private-book',
    title: 'Water: notes',
    format: 'pdf' as const,
    author: 'Observer',
    pages: 90,
    page: 1,
    fraction: 0,
    updated: 200,
  }
  const a = {
    bookId: book.id,
    page: 42,
    quote: 'Older [[ghost]] passage',
    highlightId: 'private-mark',
    entryId: 'private-first',
  }
  const b = { bookId: book.id, page: 87, quote: '', entryId: 'private-page' }
  data.books = [book, { ...book, id: 'other-book', title: 'Water? notes' }]
  const writing = {
    ...idea('private-main', 'Current', 'A fact.[^2] A second fact.[^1] See [[Watch the river]].'),
    sources: [b, a],
    source: b,
    links: ['private-page', 'private-first'],
    predecessor: 'private-root',
  }
  const entry = {
    ...idea(a.entryId, 'Watch the river', 'See [[Current]].'),
    tags: ['river banks', 'weather'],
    source: a,
    role: 'reference' as const,
  }
  data.notes = [
    writing,
    { ...idea(b.entryId, 'Layering', 'A change in temperature.'), role: 'reference', source: b },
    entry,
    idea('private-root', 'River / valley'),
  ]
  data.highlights = [
    { ...a, id: a.highlightId, color: 'mint' },
    { id: 'older-mark', bookId: book.id, quote: 'Uncommented.', page: 12, color: 'mint' },
    { id: 'second', bookId: 'other-book', page: 3, quote: 'Another volume.', color: 'mint' },
  ]
  data.deletedEntries = [
    {
      id: 'private-deletion',
      at: 4,
      note: { ...entry, title: 'Forgotten', body: 'Recover only from history.' },
    },
  ]
  const files = await vault(data)
  expect(files.map((f) => f.name)).toEqual([
    'Current.md',
    'River - valley.md',
    'Reference note - Water- notes.md',
    'Reference note - Water- notes-2.md',
  ])
  const [main, , reading, other] = await Promise.all(files.map((f) => f.text()))
  expect(main).toContain('## Sources')
  expect(main).toContain('1. Water: notes · p. 87')
  expect(main).toContain('2. Water: notes · p. 42')
  expect(main).toContain('> A change in temperature.')
  expect(main).toContain('## Continues from\n\n[[River - valley]]')
  expect(main).toContain('See [[Reference note - Water- notes]].')
  expect(main.match(/- \[\[Reference note - Water- notes\]\]/g)).toHaveLength(1)
  expect(reading.indexOf('Uncommented.')).toBeLessThan(reading.indexOf('## Page 42'))
  expect(reading.indexOf('## Page 42')).toBeLessThan(reading.indexOf('## Page 87'))
  expect(reading.match(/Older &#91;&#91;ghost&#93;&#93; passage/g)).toHaveLength(1)
  expect(reading).toContain('## Page 42\n\n> Older')
  expect(reading).toContain('## Page 87\n\nA change in temperature.')
  expect(reading.split('See [[Current]].')).toHaveLength(2)
  expect(reading).toContain('#river banks #weather')
  expect(reading + main).not.toMatch(/Watch the river|Layering/)
  expect(entry.title).toBe('Watch the river')
  expect(reading).not.toContain('Another volume.')
  expect(other).toContain('Another volume.')
  expect(main + reading + other).not.toMatch(/private-|older-mark|Forgotten|Recover only from history/)
  const { notes } = await readMarkdown(files, [])
  expect(notes[0].predecessor).toBe(notes[1].id)
  expect(notes[0].links).toEqual([notes[2].id])
  expect(notes[0].body).not.toContain('## Continues from')
  expect(notes[2].role).toBe('reference')
  const single = (await readMarkdown(files.slice(0, 1), [])).notes[0]
  expect(single.predecessor).toBeUndefined()
  expect(single.body).toContain('[[River - valley]]')
})

it('keeps edited or impossible placement as text instead of importing a cyclic train', async () => {
  const a = { ...idea('a', 'A'), predecessor: 'b' }
  const b = { ...idea('b', 'B'), predecessor: 'a' }
  const files = await vault({ ...blank(), notes: [a, b] })
  const { notes } = await readMarkdown(files, [])
  expect(notes.every((n) => !n.predecessor)).toBe(true)
  expect(notes[0].body).toContain('## Continues from')
  expect(notes[1].body).toContain('[[A]]')
  const edited = (await files[0].text()).replace('## Continues from', '## Edited')
  const [changed] = (await readMarkdown([new File([edited], files[0].name)], [idea('b', 'B')])).notes
  expect(changed.predecessor).toBeUndefined()
  expect(changed.body).toContain('## Edited')
})
