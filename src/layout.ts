import { forceSimulation, forceLink, forceCollide, forceX, forceY, forceManyBody } from 'd3-force'
import type { Note, Point } from './types'
import { graph } from './links'
export function layout(notes: Note[], positions: Record<string, Point>) {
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
  const adjacency = new Map(notes.map((n) => [n.id, [] as string[]]))
  for (const [s, t] of graph(notes)) {
    adjacency.get(s)?.push(t)
    adjacency.get(t)?.push(s)
  }
  const seen = new Set([a])
  const queue = [[a]]
  for (let i = 0; i < queue.length; i++) {
    const path = queue[i],
      last = path.at(-1)!
    if (last === b) return path
    for (const other of adjacency.get(last) ?? [])
      if (!seen.has(other)) {
        seen.add(other)
        queue.push([...path, other])
      }
  }
  return []
}

// Put the first two rings of a note's neighborhood into a balanced outline.
// A node with more than one parent is assigned to its closest branch once.
export function branches(notes: Note[], root: string) {
  const adjacency = new Map(notes.map((n) => [n.id, [] as string[]]))
  for (const [a, b] of graph(notes)) {
    adjacency.get(a)?.push(b)
    adjacency.get(b)?.push(a)
  }
  const seen = new Set([root, ...(adjacency.get(root) ?? [])])
  const tree = (adjacency.get(root) ?? [])
    .map((id) => {
      const children = (adjacency.get(id) ?? []).filter((child) => !seen.has(child))
      children.forEach((c) => seen.add(c))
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
  return { points, edges }
}

// Phone screens have room for two touch-sized cards per row.
export function portrait(notes: Note[], positions: Record<string, Point>) {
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
