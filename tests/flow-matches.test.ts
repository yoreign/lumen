import { expect, it } from 'vitest'
import { reflectionQuery } from '../src/discovery/flowMatches'
import { suggestions } from '../src/links'
import type { Note } from '../src/types'
import { blank } from '../src/seed'
import { addPin, newBoard, publish } from '../src/studio/model'

function note(id: string, body = '', title = id): Note {
  return { id, title, body, created: 1, updated: 1, links: [], tags: [] }
}

const paper = {
  id: 'passage/1',
  title: 'Heat flow · p. 3',
  body: 'Delayed sensors can mask a temperature rise.',
}

it('omits an empty Studio source note for the same quoted passage but keeps actual commentary', () => {
  const source = { bookId: 'paper', page: 1, quote: paper.body, start: 0, end: paper.body.length }
  const board = addPin(
    { ...newBoard('When should I lower the heat?'), draft: 'Anticipate the delay.' },
    { source },
    'support',
  )
  const { data } = publish(blank(), board, { title: 'Thermal response', includeOutline: true })
  const stub = data.notes.find((n) => n.source)!
  expect(stub.body).toBe('')
  const insight = { ...note('annotated', 'Delayed sensors hide overshoot.'), source }
  const { rows } = reflectionQuery({ ...paper, source }, 'Delayed sensors hide overshoot.', '', [
    ...data.notes,
    insight,
  ])
  expect(rows).not.toContain(stub)
  expect(rows).toContain(insight)
})

it('scans the original passage and a corrected explanation without being handed a note title', () => {
  const target = note('roast', 'Delayed sensors can hide thermal overshoot.', 'A burnt batch')
  const other = note('lakes', 'The temperature of water in the lake.')
  const waiting = note('check', target.body + ' A pending answer about thermal inertia.')
  const notes = [other, target, waiting]
  const original = JSON.stringify(notes)
  const { query, rows } = reflectionQuery(
    paper,
    'Thermal inertia causes overshoot.',
    undefined,
    notes,
    'check',
  )
  expect(rows).toContain(query)
  const matches = suggestions(query, rows, 'reflection')
  expect(matches.map((hit) => hit.n.title)).toEqual(['A burnt batch'])
  expect(matches[0].shared).toContain('overshoot')
  expect(matches[0].shared).toContain('delayed')
  expect(JSON.stringify(notes)).toBe(original)
})

it('keeps title evidence inspectable and leaves the starting note out', () => {
  const start = note('a', 'A long response', 'Feedback in action')
  const target = note('b', 'Apply less heat sooner.', 'A burnt batch')
  const { query, rows } = reflectionQuery(
    { ...start, note: start },
    'Why did I get [[A burnt batch]]?',
    '',
    [start, target],
  )
  expect(rows).not.toContain(start)
  expect(suggestions(query, rows, 'reflection')).toMatchObject([{ n: target, mention: 'from' }])
})

it('leaves room for both texts and rejects weak or empty evidence', () => {
  const target = note('kitchen', 'Steam can mask temperature shifts in the sensors.')
  const distant = note('kites', 'Changing temperature.')
  const { query, rows } = reflectionQuery(paper, 'Warming '.repeat(10000), 'Notes', [target, distant])
  expect(query.body.length).toBeLessThan(8192)
  expect(suggestions(query, rows, 'reflection').map((h) => h.n.id)).toEqual(['kitchen'])
  const empty = reflectionQuery(paper, '', '', [])
  expect(suggestions(empty.query, empty.rows, 'reflection')).toEqual([])
})

it('filters weak short-word matches before choosing the three to show', () => {
  const words = 'pump harm busy warm room'
  const promising = note('relevant', 'A warm room.')
  const weak = ['pump', 'harm', 'busy'].map((word, i) => note('weak' + i, word))
  const background = Array.from({ length: 20 }, (_, i) => note('fixture' + i, i < 10 ? 'warm' : 'room'))
  const { query, rows } = reflectionQuery(paper, words, '', [...weak, promising, ...background])
  expect(suggestions(query, rows, 'reflection').map((hit) => hit.n.id)).toEqual(['relevant'])
})
