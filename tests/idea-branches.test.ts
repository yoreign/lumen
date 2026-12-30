import { expect, it } from 'vitest'
import { assignAddresses, nextAddress, isAddress, validPredecessor } from '../src/zettel/branches'
import { connectionNodes, verifiedTrain } from '../src/maps/connections'
import { originalBranches, shortestPath } from '../src/layout'
import { indexIdeas, suggestions } from '../src/links'
import { newMap, moveStep, planContinuation, appendSteps } from '../src/maps/model'
import { compose } from '../src/mapStudy/diagram'
import { blank } from '../src/seed'
import { putBoard, pinLabel, addPin, hasPin, publish } from '../src/studio/model'
import { studioMarkdown } from '../src/studio/markdown'
import { reflectionQuery } from '../src/discovery/flowMatches'
import type { Note } from '../src/types'

const idea = (id: string, changes: Partial<Note> = {}): Note => ({
  id,
  title: id,
  body: '',
  created: 1,
  updated: 1,
  links: [],
  tags: ['Memory'],
  ...changes,
})
const entry = idea('source', {
  role: 'reference',
  source: { bookId: 'book', page: 42, quote: 'Practice', entryId: 'source' },
})
const jot = idea('jot', { role: 'fleeting', links: ['a', 'b'] })
const a = idea('a', { links: [entry.id] })
const b = idea('b', { body: '[[source]]' })
const c = idea('c', { predecessor: 'a' })
const all = [a, b, c, entry, jot]
it('allocates narrowing and sibling branches once, including an out-of-order import', () => {
  const draft = [idea('d', { predecessor: 'c' }), a, c, idea('e', { predecessor: 'a' }), b, entry, jot]
  const assigned = assignAddresses(draft)
  expect(assigned.map((n) => n.address)).toEqual([
    '1.1a1',
    '1.1',
    '1.1a',
    '1.1b',
    '2.1',
    undefined,
    undefined,
  ])
  expect(draft.every((n) => !n.address)).toBe(true)
  expect(assignAddresses(assigned)).toBe(assigned)
  expect(nextAddress(assigned, 'a')).toEqual('1.1c')
  const renamed = assigned.map((n) => (n.id === 'c' ? { ...n, title: 'Changed', links: ['b'] } : n))
  expect(assignAddresses(renamed)).toBe(renamed)
  const history = [{ id: 'delete', at: 1, kind: 'delete' as const, note: assigned[3] }]
  expect(
    nextAddress(
      assigned.filter((n) => n.id !== 'e'),
      'a',
      history,
    ),
  ).toBe('1.1c')
  expect(assigned.slice(0, 5).every((n) => isAddress(n.address!))).toBe(true)
})
it('rejects cycles, unavailable or supporting predecessors and conflicting saved addresses', () => {
  expect(validPredecessor(all, 'a', 'c')).toBe(false)
  expect(validPredecessor(all, 'a', entry.id)).toBe(false)
  expect(validPredecessor(all, undefined, 'c')).toBe(true)
  for (const parent of ['a', 'c', entry.id, jot.id, 'gone']) {
    expect(() => assignAddresses([{ ...a, predecessor: parent }, c, entry, jot])).toThrow()
  }
  expect(() =>
    assignAddresses([
      { ...a, address: '1.1' },
      { ...b, address: '1.1' },
    ]),
  ).toThrow()
})
it('allocates ten thousand roots and more than 26 siblings without mutating older addresses', () => {
  const roots = Array.from({ length: 10000 }, (_, i) => idea(String(i)))
  const replies = Array.from({ length: 28 }, (_, i) => idea('r' + i, { predecessor: '0' }))
  const assigned = assignAddresses([...roots, ...replies])
  expect(assigned[9999].address).toBe('10000.1')
  expect(assigned.at(-2)?.address).toBe('1.1aa')
  expect(new Set(assigned.map((n) => n.address)).size).toBe(assigned.length)
})
it('keeps membership, evidence, paths and original branches distinct in either direction', () => {
  const hub = newMap('Memory', 'hub', ['a', 'b'])
  const one = newMap('First', 'train', ['a', 'b'])
  const two = newMap('Second', 'train', ['b', 'a'])
  one.structure!.showInConnections = true
  const map = connectionNodes(all, [hub, one, two, { ...one, id: 'hidden', hidden: true }])
  expect(map.nodes.map((n) => n.title)).toEqual(['a', 'b', 'c', 'Memory', 'First'])
  expect(map.members).toHaveLength(4)
  expect(shortestPath(all, 'a', 'b')).toEqual([])
  expect(verifiedTrain(all, ['a', entry.id, 'b'])).toBeUndefined()
  expect(verifiedTrain(all, ['a', 'b'])).toBeUndefined()
  expect(shortestPath(all, 'a', 'c')).toEqual(['a', 'c'])
  const linked = all.map((n) => (n === c ? { ...n, links: ['b'] } : n))
  const path = shortestPath(linked, 'a', 'b')
  expect(path).toEqual(['a', 'c', 'b'])
  expect(verifiedTrain(linked, path)?.directions).toEqual(['backward', 'forward'])
  expect(verifiedTrain(all, path)).toBeUndefined()
  expect(originalBranches(linked, 'c').edges).toEqual([['a', 'c']])
  const moved = moveStep(one.structure!, 'b', 'ArrowUp')
  expect(moved.steps).toEqual(two.structure!.steps)
  expect(moved.showInConnections).toBe(true)
  expect(shortestPath(all, 'a', 'b')).toEqual([])
  expect(
    connectionNodes(all, [hub, { ...one, structure: { ...moved, showInConnections: false } }]).maps.size,
  ).toBe(1)
})
it('filters before resolving idea paths, worker ranking, Flow fallback and flashcard diagrams', () => {
  expect(indexIdeas(all).edges).toEqual([['c', 'a']])
  expect(suggestions(a, all, 'all').map((h) => [h.n.id, h.via])).toEqual([['b', undefined]])
  expect(reflectionQuery({ ...a, note: a }, 'test', undefined, all).rows.map((n) => n.id)).toEqual([
    'b',
    'c',
    '/reflection',
  ])
  expect(compose(all, a, [entry, c, jot], jot).branches.map((x) => x.note.id)).toEqual(['c'])
  expect(() => compose(all, entry, [a, b])).toThrow()
  // A later capture owns this duplicate title. Filtering before title
  // resolution would incorrectly manufacture a wiki link between ideas.
  const duplicate = [...all, idea('mine', { title: 'source' }), { ...entry, id: 'other' }]
  expect(shortestPath(duplicate, 'b', 'mine')).toEqual([])
})
it('rejects a mixed membership batch and keeps a reference entry in Studio once', () => {
  const board = newMap('Outline', 'train', ['a'])
  const data = putBoard({ ...blank(), notes: all }, board)
  const invalid = appendSteps(board, ['b', entry.id])
  expect(putBoard(data, invalid).boards).toEqual(data.boards)
  expect(planContinuation({ ...data, boards: [invalid] }, invalid.id, entry.id).anchor).toBeUndefined()
  const pin = addPin(board, { source: entry.source! }, 'support')
  expect(hasPin(pin, { noteId: entry.id })).toBe(true)
  const saved = publish(
    data,
    { ...pin, draft: 'Why this matters' },
    { title: 'Response', includeOutline: true },
  )
  expect(saved.note.sources).toEqual([entry.source])
  expect(saved.data.notes.filter((n) => n.role === 'reference')).toEqual([entry])
})
it('keeps the last deleted entry title out of Studio and Markdown', () => {
  const missing = { ...entry, title: 'Deleted private passage' }
  const data = { ...blank(), noteHistory: [{ id: 'v', kind: 'delete' as const, at: 1, note: missing }] }
  const pin = { noteId: entry.id }
  expect(pinLabel(data, pin)).not.toContain(missing.title)
  const board = addPin(newMap('Outline', 'train'), pin, 'support')
  expect(studioMarkdown(data, board)).not.toContain(missing.title)
})
