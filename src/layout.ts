import { forceSimulation, forceLink, forceCollide, forceX, forceY, forceManyBody } from 'd3-force'
import type { Note, Point } from './types'
import { graph, indexNotes } from './links'

export const networkLimit = 160
export const branchPage = 16

// Keep close links on neighboring cells. Walk each component once, putting
// disconnected notes with the same topic together. The serpentine order
// keeps row boundaries local for reading paths and long note chains.
export function lattice(notes: Note[], positions: Record<string, Point>) {
  const { adjacent } = indexNotes(notes)
  const groups = new Map<string | undefined, string[]>()
  for (const n of notes) {
    const key = n.tags[0]
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(n.id)
  }
  const seen = new Set<string>()
  const order: string[] = []
  for (const group of groups.values()) {
    for (const start of group) {
      if (seen.has(start)) continue
      const next = order.length
      order.push(start)
      seen.add(start)
      for (let p = next; p < order.length; p++) {
        for (const id of adjacent.get(order[p]) ?? []) {
          if (seen.has(id)) continue
          seen.add(id)
          order.push(id)
        }
      }
    }
  }
  const cols = Math.ceil(Math.sqrt(notes.length)),
    rows = Math.ceil(notes.length / cols)
  const points: Record<string, Point> = {}
  for (const [i, id] of order.entries()) {
    const row = Math.floor(i / cols)
    const col = row % 2 ? cols - 1 - (i % cols) : i % cols
    points[id] = positions[id] ?? {
      x: (col - (cols - 1) / 2) * 198 + (row % 2 ? 19 : -19),
      y: (row - (rows - 1) / 2) * 124 + (col % 2 ? 8 : -8),
    }
  }
  return points
}

export function layout(notes: Note[], positions: Record<string, Point>) {
  if (notes.length > networkLimit) return lattice(notes, positions)
  const edges = graph(notes)
  const groups = [...new Set(notes.map((n) => n.tags[0]))]
  const nodes = notes.map((n) => {
    const group = groups.indexOf(n.tags[0])
    const theta = (2 * Math.PI * group) / groups.length + Math.PI
    const r = groups.length === 1 ? 0 : Math.min(480, 140 + groups.length * 25)
    return {
      id: n.id,
      tx: r * Math.cos(theta),
      ty: r * Math.sin(theta) * 0.82,
      fx: positions[n.id]?.x,
      fy: positions[n.id] ? positions[n.id].y / 0.78 : undefined,
      x: 0,
      y: 0,
    }
  })
  const sim = forceSimulation(nodes)
    .force(
      'edges',
      forceLink(edges.map(([source, target]) => ({ source, target })))
        .id((n: any) => n.id)
        .distance(166)
        .strength(0.25),
    )
    .force('repel', forceManyBody().strength(-900))
    .force('x', forceX<(typeof nodes)[number]>((n) => n.tx).strength(0.14))
    .force('y', forceY<(typeof nodes)[number]>((n) => n.ty).strength(0.21))
    .force('collide', forceCollide(84).iterations(2))
    .stop()
  sim.tick(Math.max(40, Math.min(150, 10000 / Math.max(1, nodes.length))))
  return Object.fromEntries(nodes.map((n) => [n.id, { x: n.x, y: n.y * 0.78 }])) as Record<string, Point>
}
export function shortestPath(notes: Note[], a: string, b: string) {
  const { adjacent } = indexNotes(notes)
  if (!adjacent.has(a) || !adjacent.has(b)) return []
  const previous = new Map<string, string | undefined>([[a, undefined]])
  const queue = [a]
  for (let i = 0; i < queue.length; i++) {
    const last = queue[i]
    if (last === b) {
      const path: string[] = []
      for (let id: string | undefined = b; id; id = previous.get(id)) path.push(id)
      return path.reverse()
    }
    for (const other of adjacent.get(last) ?? []) {
      if (previous.has(other)) continue
      previous.set(other, last)
      queue.push(other)
    }
  }
  return []
}

// Put the first two rings of a note's neighborhood into a balanced outline.
// A node with more than one parent is assigned to its closest branch once.
export function branches(notes: Note[], root: string, page = 0) {
  const { adjacent } = indexNotes(notes)
  const neighbors = [...(adjacent.get(root) ?? [])]
  const pages = Math.max(1, Math.ceil(neighbors.length / branchPage))
  const first = Math.min(pages - 1, page) * branchPage
  const direct = neighbors.slice(first, first + branchPage)
  const seen = new Set([root, ...neighbors])
  const maxChildren = Math.max(1, Math.floor((32 - direct.length) / Math.max(1, direct.length)))
  let clipped = false
  const tree = direct
    .map((id) => {
      const children: string[] = []
      for (const child of adjacent.get(id) ?? []) {
        if (seen.has(child)) continue
        if (children.length === maxChildren) {
          clipped = true
          break
        }
        children.push(child)
        seen.add(child)
      }
      return { id, children, height: Math.max(1, children.length) }
    })
    .sort((a, b) => b.height - a.height)
  const sides = [
    { sign: -1, height: 0, items: [] as typeof tree },
    { sign: 1, height: 0, items: [] as typeof tree },
  ]
  for (const item of tree) {
    const side = sides[0].height < sides[1].height ? sides[0] : sides[1]
    side.height += item.height + 0.4
    side.items.push(item)
  }
  const points: Record<string, Point> = { [root]: { x: 0, y: 0 } }
  const edges: [string, string][] = []
  for (const side of sides) {
    let y = (0.4 - side.height + 1) * 51
    for (const item of side.items) {
      points[item.id] = { x: side.sign * 212, y: y + 51 * (item.height - 1) }
      edges.push([root, item.id])
      item.children.forEach((child, i) => {
        points[child] = { x: side.sign * 424, y: y + 102 * i }
        edges.push([item.id, child])
      })
      y += 102 * (item.height + 0.4)
    }
  }
  return { points, edges, pages, clipped }
}

// Phone screens have room for two touch-sized cards per row.
export function portrait(notes: Note[], positions: Record<string, Point>) {
  if (notes.length > networkLimit) return lattice(notes, positions)
  const groups = [...new Set(notes.map((n) => n.tags[0]))]
  const ordered = notes.slice().sort((a, b) => groups.indexOf(a.tags[0]) - groups.indexOf(b.tags[0]))
  return Object.fromEntries(
    ordered.map((n, i) => [
      n.id,
      positions[n.id] ?? {
        x: i % 2 ? 90 : -90,
        y: (Math.floor(i / 2) - Math.floor(ordered.length / 4)) * 98 + (i % 2 ? 21 : 0),
      },
    ]),
  )
}

// Prefer the closest node in front of the current one. Lateral distance
// carries more weight so a tiny horizontal offset above us doesn't steal →.
export function stepToward(
  notes: Note[],
  points: Record<string, Point>,
  current: Note,
  direction: string,
  candidates?: ReadonlySet<string>,
) {
  const start = points[current.id]
  if (!start || !['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(direction)) return
  const horizontal = direction === 'ArrowRight' || direction === 'ArrowLeft'
  const sign = direction === 'ArrowRight' || direction === 'ArrowDown' ? 1 : -1
  let best: Note | undefined
  let score = Infinity
  for (const note of notes) {
    const point = points[note.id]
    if (!point || (candidates && !candidates.has(note.id))) continue
    const dx = point.x - start.x
    const dy = point.y - start.y
    const ahead = sign * (horizontal ? dx : dy)
    if (ahead <= 0) continue
    const across = horizontal ? dy : dx
    const cost = ahead + (2 * across * across) / ahead
    if (cost < score) {
      score = cost
      best = note
    }
  }
  return best
}
