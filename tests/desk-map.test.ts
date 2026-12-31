import { expect, test } from 'vitest'
import { deskMap } from '../src/deskMap'

test('Desk keeps dots clear of every title, even with densely grouped or untagged ideas', () => {
  for (const count of [0, 1, 2, 3, 5, 28]) {
    const ideas = Array.from({ length: 28 }, (_, i) => ({
      id: String(i),
      tags: count ? [String(i % count)] : [],
    }))
    const points = [...deskMap(ideas).values()]
    const labels = points.filter((p) => p.main)
    expect(points).toHaveLength(ideas.length)
    expect(labels).toHaveLength(Math.max(1, Math.min(count, 3)))
    for (const p of points) {
      expect(p.x >= 9 && p.x <= 411 && p.y >= 9 && p.y <= 237).toBe(true)
      for (const label of labels) {
        const inTitle = Math.abs(label.x - p.x) < 98 && label.y - p.y >= 12 && label.y - p.y <= 44
        expect(inTitle).toBe(false)
      }
      for (const other of points) {
        if (other !== p)
          expect(Math.hypot(p.x - other.x, p.y - other.y)).toBeGreaterThanOrEqual(p.main ? 25 : 15)
      }
    }
  }
})

test('Desk keeps the same anchor for each topic when the first topic fills the list', () => {
  const notes = Array.from({ length: 28 }, (_, i) => ({
    id: String(i),
    tags: [i === 27 ? 'memory' : i === 26 ? 'attention' : 'systems'],
  }))
  const initial = deskMap(notes)
  expect(initial.get('0')?.main).toBe(true)
  expect(initial.get('26')?.main).toBe(true)
  expect(initial.get('27')?.main).toBe(true)
  expect(deskMap(notes)).toEqual(initial)
  expect(deskMap([]).size).toBe(0)
})
