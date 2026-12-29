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
