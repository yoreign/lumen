import type { Structure } from '../types'

export interface Position {
  x: number
  y: number
}
export interface Vertex extends Position {
  index: number
  address: string
}
export interface Diagram {
  vertices: Vertex[]
  edges: { from: number; to: number; spine: boolean }[]
  center?: Position
  width: number
  height: number
}
export const cardWidth = 202,
  cardHeight = 86
const dx = cardWidth + 68,
  dy = cardHeight + 24

// A hub has a title at its center. A train uses its first-level notes as
// the spine. These edges describe placement only, never semantic links.
export function arrange(structure: Structure): Diagram {
  const steps = structure.steps
  const hub = structure.kind === 'hub'
  const roots: number[] = [],
    children = steps.map(() => [] as number[])
  const stack: number[] = [],
    address: number[] = []
  const vertices: Vertex[] = [],
    edges: Diagram['edges'] = []
  steps.forEach((step, index) => {
    const depth = step.level ?? 0
    const siblings = depth ? children[stack[depth - 1]] : roots
    if (depth) edges.push({ from: stack[depth - 1], to: index, spine: false })
    else if (hub) edges.push({ from: -1, to: index, spine: false })
    else if (siblings.length) edges.push({ from: siblings.at(-1)!, to: index, spine: true })
    siblings.push(index)
    stack[depth] = index
    address[depth] = siblings.length
    vertices.push({ index, x: 0, y: 0, address: address.slice(0, depth + 1).join('.') })
  })
  // Short offshoots tuck below their parent. This keeps a six-note hub
  // readable in three columns instead of requiring five columns of space.
  const tuck = hub && steps.every((s, i) => (s.level ?? 0) <= 1 && children[i].length <= 1)
  const sizes = steps.map(() => 1)
  for (let i = steps.length - 1; i >= 0; i--) {
    if (tuck) {
      sizes[i] = 1 + children[i].length
      continue
    }
    sizes[i] = Math.max(
      1,
      children[i].reduce((sum, child) => sum + sizes[child], 0),
    )
  }
  const sides = [0, 0]
  function position(i: number, x: number, top: number, direction: number) {
    const node = vertices[i]
    node.x = x
    if (tuck) {
      node.y = top
      if (children[i].length) position(children[i][0], x + direction * 20, top + dy, direction)
      return
    }
    node.y = top + ((sizes[i] - 1) * dy) / 2
    let cursor = top
    for (const child of children[i]) {
      position(child, x + direction * dx, cursor, direction)
      cursor += dy * sizes[child]
    }
  }
  // A single row of independent steps reads better as a continuous
  // winding path than as a tall, empty column.
  if (!hub && roots.length === steps.length && roots.length > 1) {
    const columns = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(roots.length))))
    roots.forEach((i, n) => {
      const row = Math.floor(n / columns)
      const col = row % 2 ? columns - 1 - (n % columns) : n % columns
      Object.assign(vertices[i], { x: col * dx, y: row * dy })
    })
  } else {
    const assignment = roots.map((i) => {
      const side = hub && sides[0] > sides[1] ? 1 : 0
      sides[side] += sizes[i]
      return side
    })
    const tops = sides.map((size) => (-(size - 1) * dy) / 2)
    roots.forEach((i, k) => {
      const side = assignment[k],
        direction = side ? -1 : 1
      position(i, hub ? direction * dx : 0, tops[side], direction)
      tops[side] += sizes[i] * dy
    })
  }
  const center = hub ? { x: 0, y: 0 } : undefined
  const points = center ? [center, ...vertices] : vertices
  const left = Math.min(0, ...points.map((p) => p.x)),
    top = Math.min(0, ...points.map((p) => p.y))
  const right = Math.max(0, ...points.map((p) => p.x)),
    bottom = Math.max(0, ...points.map((p) => p.y))
  for (const p of points) {
    p.x += cardWidth / 2 - left
    p.y += cardHeight / 2 - top
  }
  return { vertices, edges, center, width: right - left + cardWidth, height: bottom - top + cardHeight }
}

export function curve(from: Position, to: Position) {
  const mid = (from.x + to.x) / 2
  return (
    'M' +
    from.x +
    ',' +
    from.y +
    ' C' +
    mid +
    ',' +
    from.y +
    ' ' +
    mid +
    ',' +
    to.y +
    ' ' +
    to.x +
    ',' +
    to.y
  )
}

// Show a direct note link alongside the authored path. Bend along the
// gutter so a third card between two ideas doesn't conceal their link.
export function linkCurve(from: Position, to: Position, plan: Diagram) {
  if (Math.abs(from.x - to.x) < cardWidth) {
    const direction = from.x < plan.width / 2 ? 1 : -1
    const a = from.x + direction * (cardWidth / 2)
    const b = to.x + direction * (cardWidth / 2)
    const detour = direction * (Math.abs(from.y - to.y) > dy ? 59 : 34)
    return `M${a},${from.y} C${a + detour},${from.y} ${b + detour},${to.y} ${b},${to.y}`
  }
  if (from.y === to.y && Math.abs(from.x - to.x) > dx) {
    const direction = from.y < plan.height / 2 ? 1 : -1
    const y = from.y + direction * (cardHeight / 2)
    const lane = y + direction * 16
    return `M${from.x},${y} C${from.x},${lane} ${to.x},${lane} ${to.x},${y}`
  }
  const edge = Math.sign(to.x - from.x) * (cardWidth / 2)
  return curve({ x: from.x + edge, y: from.y - 17 }, { x: to.x - edge, y: to.y - 17 })
}
