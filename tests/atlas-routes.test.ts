import { expect, it } from 'vitest'
import { routeConnections } from '../src/atlasRoutes'
import { layout } from '../src/layout'
import { graph } from '../src/links'
import { seed } from '../src/seed'
import type { Point } from '../src/types'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

// Sample the actual SVG curves, including the unchanged MapEdges cubic. Merely
// checking polyline corners would miss a curve cutting through a label.
function trace(start: Point, end: Point, path?: string) {
  const samples = [start]
  function draw(...points: Point[]) {
    const polygon = [samples.at(-1)!, ...points]
    const count = Math.ceil(points.reduce((length, p, i) => length + distance(p, polygon[i]), 0))
    for (let i = 1; i <= count; i++) {
      const t = i / count
      let row = polygon
      while (row.length > 1) {
        row = row.slice(1).map((p, k) => ({
          x: row[k].x * (1 - t) + p.x * t,
          y: row[k].y * (1 - t) + p.y * t,
        }))
      }
      samples.push(row[0])
    }
  }
  if (path) {
    expect(path.startsWith(`M${start.x} ${start.y} `)).toBe(true)
    expect(path).not.toMatch(/NaN|Infinity/)
    for (const [, command, coordinates] of path.matchAll(/([LQ])([^LQ]+)/g)) {
      const [x, y, u, v] = coordinates.trim().split(' ').map(Number)
      if (command === 'L') draw({ x, y })
      else draw({ x, y }, { x: u, y: v })
    }
  } else {
    const x = (start.x + end.x) / 2
    draw({ x, y: start.y }, { x, y: end.y }, end)
  }
  expect(samples.at(-1)).toEqual(end)
  return samples
}

function check(points: Record<string, Point>, selected: [string, string][]) {
  const routes = routeConnections(points, selected)
  for (const [from, to] of selected) {
    const a = points[from]
    const b = points[to]
    const key = from + '/' + to
    const samples = trace(a, b, routes.get(key))
    for (const [id, p] of Object.entries(points)) {
      if (p === a || p === b) continue
      const blocked = samples.some((q) => Math.abs(p.x - q.x) < 77.5 && Math.abs(p.y - q.y) < 44.5)
      if (blocked) throw Error(`${key} crosses ${id}`)
    }
  }
  return routes
}

it('keeps each selected spoke clear of every unrelated label and distinct in the example network', () => {
  const { notes, positions } = seed().data
  const points = layout(notes, positions)
  const edges = graph(notes)
  for (const { id } of notes) {
    const active = edges.filter((pair) => pair.includes(id))
    const routes = check(points, active)
    const spokes: Point[][] = []
    for (const [from, to] of active) {
      const a = points[from]
      const b = points[to]
      const key = from + '/' + to
      const line = trace(a, b, routes.get(key))
      const length = line.slice(1).reduce((sum, p, i) => sum + distance(p, line[i]), 0)
      expect(length, key).toBeLessThan(distance(a, b) * 2)
      // Ignore the pieces hidden under the endpoint cards.
      const visible = line.filter((p) =>
        [a, b].every((q) => Math.abs(q.x - p.x) > 76 || Math.abs(q.y - p.y) > 32),
      )
      for (const other of spokes) {
        const touches = visible.some((p) =>
          other.some((q) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 < 2.5 ** 2),
        )
        expect(touches, `${id} shares a visible stroke on ${key}`).toBe(false)
      }
      spokes.push(visible)
    }
  }
})

it('preserves unobstructed cubics and catches obstacles that only the cubic would touch', () => {
  const points = { a: { x: 0, y: 0 }, b: { x: 960, y: 680 }, above: { x: 0, y: -220 } }
  const blocked = { ...points, label: { x: 285, y: 106 } }
  expect(routeConnections(points, [['a', 'b']]).size).toBe(0)
  const routes = check(blocked, [
    ['a', 'b'],
    ['a', 'above'],
  ])
  expect([...routes.keys()]).toEqual(['a/b'])
})

it('handles horizontal and vertical chain segments in either direction without moving pins', () => {
  const points = {
    a: { x: -370, y: -240 },
    b: { x: 0, y: -240 },
    c: { x: 0, y: 180 },
    left: { x: -180, y: -240 },
    upper: { x: 0, y: -120 },
    lower: { x: 0, y: 28 },
  }
  const before = structuredClone(points)
  for (const reverse of [false, true]) {
    const pairs: [string, string][] = reverse
      ? [
          ['b', 'a'],
          ['c', 'b'],
        ]
      : [
          ['a', 'b'],
          ['b', 'c'],
        ]
    const routes = check(points, pairs)
    expect(routes.size).toBe(2)
    for (const d of routes.values()) expect(d).toContain('Q')
    expect(routeConnections(points, pairs)).toEqual(routes)
  }
  expect(points).toEqual(before)
})

it('routes long spokes through a 160-card grid and falls back for covered or absent endpoints', () => {
  const grid = Object.fromEntries(
    Array.from({ length: 160 }, (_, i) => ['p' + i, { x: (i % 13) * 182, y: Math.floor(i / 13) * 116 }]),
  )
  const long: [string, string][] = ['p12', 'p156', 'p147', 'p155'].map((end) => ['p0', end])
  expect(check(grid, long).size).toBe(long.length)
  const pinned = { ...grid, covered: { ...grid.p0 } }
  expect(routeConnections(pinned, [['p0', 'covered'], ['missing', 'p0'], ...long]).size).toBe(0)
})
