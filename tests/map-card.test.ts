import { expect, it } from 'vitest'
import { stepToward } from '../src/layout'
import { seed } from '../src/seed'
import { compose, maskFor, maxBranches, questionFor } from '../src/mapStudy/diagram'
import type { Note } from '../src/types'

it('keeps the chosen idea in frame when a hub has more connected notes than a card can fit', () => {
  const {
    data: { notes },
  } = seed()
  const origin = notes[0]
  for (const count of [1, 2, 3, 4, 5, 6, 7, 11, 803]) {
    const group = Array.from({ length: count }, (_, i) => ({
      ...notes[1],
      id: 'entry-' + i,
      title: 'Branch ' + i,
    }))
    const target = group.at(-1)!
    const diagram = compose([origin, ...group], origin, group, target)
    expect(diagram.branches).toHaveLength(Math.min(count, maxBranches))
    expect(diagram.branches.some((n) => n.note === target)).toBe(true)
    for (const {
      place: { x, y, w, h },
    } of diagram.branches) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0)
      expect(x + w).toBeLessThanOrEqual(diagram.width)
      expect(y + h).toBeLessThanOrEqual(diagram.height)
    }
    for (const mode of ['center', 'branch', 'relation'] as const) {
      const { x, y, w, h } = maskFor(diagram, mode, target)
      expect(w).toBeGreaterThan(0)
      expect(h).toBeGreaterThan(0)
      expect(x).toBeGreaterThanOrEqual(0)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(x + w).toBeLessThanOrEqual(1)
      expect(y + h).toBeLessThanOrEqual(1)
    }
  }
})
it('gives equivalent hidden and revealed descriptions, including incoming links', () => {
  const {
    data: { notes },
  } = seed()
  const [origin, target] = notes
  const diagram = compose(notes, origin, [target])
  const core = questionFor(diagram, 'center', target)
  expect(core.cue).not.toContain(origin.title)
  expect(core.description).toContain(origin.title)
  expect(core.noteId).toBe(origin.id)
  const side = questionFor(diagram, 'branch', target)
  expect(side.cue).not.toContain(target.title)
  expect(side.description).toContain(target.title)
  expect(side.noteId).toBe(target.id)
  expect(side.back).toBe(target.title)
  const link = questionFor(diagram, 'relation', target)
  const reversed = questionFor(compose(notes, target, [origin]), 'relation', origin)
  expect(link.back).toBe(reversed.back)
  expect(link.front).toBe(reversed.front)
  expect(reversed.noteId).toBe(target.id)
  expect(link.cue).toContain('link hidden')
  expect(link.cue).not.toContain('pairs with')
  expect(link.description).toContain('pairs with')
  expect(reversed.description).toContain('to center')
  expect(link.back).toContain('Retrieval is the action.')
})
it('bounds accessible captions without breaking surrogate pairs when writing a backup', () => {
  const {
    data: { notes },
  } = seed()
  const many = notes.slice(1, 7).map((n) => ({ ...n, title: '🌳'.repeat(400) }))
  const center = {
    ...notes[0],
    title: '🍂'.repeat(200),
    links: many.map((n) => n.id),
    descriptions: many.map((n) => ({ to: n.id, label: '🤔'.repeat(30) })),
  }
  const diagram = compose([center, ...many], center, many)
  const card = questionFor(diagram, 'relation', many[5])
  expect(card.cue.length).toBeLessThanOrEqual(800)
  expect(card.description.length).toBeLessThanOrEqual(500)
  expect(card.description).toBe(new TextDecoder().decode(new TextEncoder().encode(card.description)))
  expect(card.cue).toBe(new TextDecoder().decode(new TextEncoder().encode(card.cue)))
})
it('spatial arrows favor the requested direction and can be constrained to neighbors', () => {
  const data = seed().data.notes.slice(0, 6)
  const [a, b, c, d, e, f] = data
  const coords = Object.fromEntries(
    data.map((n: Note, i) => [
      n.id,
      [
        { x: 0, y: 0 },
        { x: 1, y: -30 },
        { x: 101, y: 8 },
        { x: 0, y: 110 },
        { x: -50, y: 0 },
        { x: 151, y: 25 },
      ][i],
    ]),
  )
  expect(stepToward(data, coords, a, 'ArrowUp')).toBe(b)
  expect(stepToward(data, coords, a, 'ArrowRight')).toBe(c)
  expect(stepToward(data, coords, a, 'ArrowDown')).toBe(d)
  expect(stepToward(data, coords, a, 'ArrowLeft')).toBe(e)
  expect(stepToward(data, coords, a, 'ArrowRight', new Set([d.id, e.id, f.id]))).toBe(f)
  expect(stepToward(data, coords, a, 'ArrowLeft', new Set([b.id, c.id]))).toBeUndefined()
  expect(stepToward(data, coords, f, 'ArrowRight')).toBeUndefined()
  expect(stepToward(data, coords, a, 'f')).toBeUndefined()
})
