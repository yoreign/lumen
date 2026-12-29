import { it, expect } from 'vitest'
import type { Note } from '../src/types'
import { graph, indexNotes } from '../src/links'
import { branches, layout, shortestPath } from '../src/layout'
import { rankedMatches } from '../src/search'

const series = (size: number, hub: boolean): Note[] =>
  Array.from({ length: size }, (_, i) => ({
    id: String(i),
    title: 'Point ' + i,
    body: i ? 'Reference [[Point ' + (hub ? 0 : i - 1) + ']]' : 'Root',
    tags: ['Cluster ' + (i % 4)],
    links: [],
    created: 0,
    updated: i,
  }))

it('traces 10,000 notes, preserves pins and reuses a single index for one snapshot', () => {
  const notes = series(10000, false)
  expect(graph(notes)).toHaveLength(9999)
  expect(indexNotes(notes).incoming.get('0')![0]).toBe(notes[1])
  expect(indexNotes(notes)).toBe(indexNotes(notes))
  expect(shortestPath(notes, '0', '9999')).toEqual(notes.map((n) => n.id))
  expect(shortestPath(notes, '1', 'no-such-id')).toEqual([])
  const points = layout(notes, { '7': { x: 1, y: 2 } })
  expect(points['7']).toEqual({ x: 1, y: 2 })
  expect(new Set(Object.values(points).map(({ x, y }) => x + '/' + y)).size).toBe(10000)
})
it('visits each direct branch in the library once and bounds second-level hubs', () => {
  const notes = series(400, true)
  const first = branches(notes, '0')
  expect(first.pages).toBe(25)
  const seen: string[] = []
  for (let i = 0; i < first.pages; i++) {
    const tree = branches(notes, '0', i)
    expect(tree.edges.length).toBeLessThanOrEqual(16)
    seen.push(...tree.edges.map(([, target]) => target))
  }
  expect(seen.sort()).toEqual(
    notes
      .slice(1)
      .map((n) => n.id)
      .sort(),
  )
  const child = branches(notes, '1')
  expect(child.clipped).toBe(true)
  expect(child.edges.length).toBeLessThanOrEqual(32)
})
it('finds exact titles even after hundreds of body hits and newer title prefixes', () => {
  const rank = rankedMatches<string>('cell', 4)
  for (let i = 0; i < 2000; i++)
    rank.add(
      'Paper ' + i,
      () => 'One cell',
      () => String(i),
    )
  for (const label of ['A cell', 'Cell wall', 'CELL'])
    rank.add(
      label,
      () => '',
      () => label,
    )
  expect(rank.results()).toEqual(['CELL', 'Cell wall', 'A cell', '0'])
})
