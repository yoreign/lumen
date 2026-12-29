import { it, expect } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { seed } from '../src/seed'
import { notesArchive, readMarkdown } from '../src/markdown'
import { branches, shortestPath } from '../src/layout'
import { suggestions, graph, related, rename } from '../src/links'

it('round trips notes, tags, citations and manually linked notes via Markdown', async () => {
  const { data } = seed()
  const archive = notesArchive(data)
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()))
  const result = await readMarkdown(
    Object.entries(files).map(([p, bytes]) => new File([new Uint8Array(bytes)], p.split('/')[1])),
    [],
  )
  expect(result.notes).toHaveLength(data.notes.length)
  expect(result.notes[0].tags).toEqual(['Memory'])
  expect(result.notes[0].body).toContain('The Art of Memory')
  expect(related(result.notes[0], result.notes).map((n) => n.title)).toEqual(
    related(data.notes[0], data.notes).map((n) => n.title),
  )
  const dup = await readMarkdown([new File(['Body'], 'feedback loops.MD')], data.notes)
  expect(dup.skipped).toBe(1)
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
