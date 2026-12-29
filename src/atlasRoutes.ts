import type { Point } from './types'

// A 152 × 86 label, with space for its border and a rounded bend.
const halfWidth = 76 + 6
const halfHeight = 43 + 6
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function obstacle(center: Point) {
  const corners: Point[] = []
  for (const dx of [-1, 1])
    for (const dy of [-1, 1])
      corners.push({ x: center.x + dx * (halfWidth + 1), y: center.y + dy * (halfHeight + 1) })
  return { center, corners }
}
type Obstacle = ReturnType<typeof obstacle>

// Clip the segment to each rectangle's x and y intervals. The earliest
// overlapping interval is the first label in the way, in either direction.
function firstHit(a: Point, b: Point, boxes: Obstacle[]) {
  // Compute the reciprocals once per ray, including axis-aligned rays.
  const invX = 1 / (b.x - a.x || 1e-9)
  const invY = 1 / (b.y - a.y || 1e-9)
  const rx = Math.abs(halfWidth * invX)
  const ry = Math.abs(halfHeight * invY)
  let first = Infinity
  let hit: Obstacle | undefined
  for (const box of boxes) {
    const tx = (box.center.x - a.x) * invX
    if (tx + rx < 0 || tx - rx > 1) continue
    const ty = (box.center.y - a.y) * invY
    const enter = Math.max(0, tx - rx, ty - ry)
    if (enter < first && enter <= Math.min(1, tx + rx, ty + ry)) {
      first = enter
      hit = box
    }
  }
  return hit
}

// Keep the normal midpoint cubic if it is clear. Its x and y are monotone,
// so each piece lies inside the rectangle between its two samples.
function clearCurve(a: Point, b: Point, boxes: Obstacle[]) {
  let last = a
  for (let i = 1; i <= 12; i++) {
    const t = i / 12
    const x = a.x + (b.x - a.x) * (1.5 * t * (1 - t) + t ** 3)
    const y = a.y + (b.y - a.y) * t * t * (3 - 2 * t)
    for (const { center } of boxes)
      if (
        Math.abs(center.x - (x + last.x) / 2) <= halfWidth + Math.abs(x - last.x) / 2 &&
        Math.abs(center.y - (y + last.y) / 2) <= halfHeight + Math.abs(y - last.y) / 2
      )
        return false
    last = { x, y }
  }
  return true
}

// Expand only corners of a blocking label and its immediate neighbors.
// Favor progress toward the target over exploring every nearly equal route.
// Give up on tightly overlapping pins rather than searching the entire map.
function detour(a: Point, b: Point, boxes: Obstacle[], used: Set<Point>) {
  const pending = [{ path: [a], cost: 0, score: 0 }]
  const costs = new Map<Point, number>([[a, 0]])
  for (let i = 0; i < 36 && pending.length; i++) {
    let next = 0
    for (let k = 1; k < pending.length; k++) if (pending[k].score < pending[next].score) next = k
    const { path, cost } = pending.splice(next, 1)[0]
    const p = path.at(-1)!
    if (cost !== costs.get(p)) continue
    const hit = firstHit(p, b, boxes)
    if (!hit) return [...path, b]
    const nearby = new Set([hit])
    for (const box of nearby) {
      for (const corner of box.corners) {
        const total = cost + distance(p, corner) + 10
        if (total >= (costs.get(corner) ?? Infinity)) continue
        const blocked = firstHit(p, corner, boxes)
        if (blocked) {
          if (nearby.size < 4) nearby.add(blocked)
          continue
        }
        costs.set(corner, total)
        // Prefer an unused side without charging for every shared bend in a corridor.
        const score = total + 1.5 * distance(corner, b) + (used.has(corner) ? 25 : 0)
        pending.push({ path: [...path, corner], cost: total, score })
      }
    }
  }
}

// Let adjacent spokes fan out instead of sharing a bend and appearing to
// lead to the same card. Only accept adjustments with two clear segments.
function spread(path: Point[], boxes: Obstacle[]) {
  const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n))
  const clear = (u: Point, p: Point, v: Point) => !firstHit(u, p, boxes) && !firstHit(p, v, boxes)
  const a = path[0]
  const b = path.at(-1)!
  const length = distance(a, b)
  const dx = (b.x - a.x) / length
  const dy = (b.y - a.y) / length
  for (let i = 1; i < path.length - 1;) {
    const p = path[i]
    if (!firstHit(path[i - 1], path[i + 1], boxes)) {
      path.splice(i, 1)
      continue
    }
    // Ease bends toward the direct line. For a single shallow bend, try
    // extra space on either side so spokes don't ride the same corner.
    const offset = clamp((p.y - a.y) * dx - (p.x - a.x) * dy, 14)
    const shallow = path.length === 3 && Math.abs(offset) < 14
    for (const shift of shallow ? [14, -14] : [offset]) {
      const q = { x: p.x + shift * dy, y: p.y - shift * dx }
      if (!clear(path[i - 1], q, path[i + 1])) continue
      path[i] = q
      break
    }
    i++
  }
  if (path.length < 3) return
  // Align the approach inside the card, keeping the SVG endpoints centered.
  const port = (p: Point, q: Point) => {
    const horizontal = Math.abs(q.x - p.x) > 3 * Math.abs(q.y - p.y)
    return { x: p.x + clamp(q.x - p.x, 32), y: horizontal ? p.y : p.y + clamp(q.y - p.y, 16) }
  }
  const start = port(a, path[1])
  const end = port(b, path.at(-2)!)
  if (clear(a, start, path[1])) path.splice(1, 0, start)
  if (clear(b, end, path.at(-2)!)) path.splice(-1, 0, end)
}

function rounded(path: Point[]) {
  const xy = (p: Point) => `${Math.round(p.x * 100) / 100} ${Math.round(p.y * 100) / 100}`
  let d = `M${path[0].x} ${path[0].y}`
  for (let i = 1; i < path.length - 1; i++) {
    const p = path[i]
    const toward = (end: Point) => {
      // A 14 px quadratic trim cuts at most 3.5 px inside the clear segments.
      const t = Math.min(0.5, 14 / distance(p, end))
      return xy({ x: p.x + t * (end.x - p.x), y: p.y + t * (end.y - p.y) })
    }
    d += ` L${toward(path[i - 1])} Q${xy(p)} ${toward(path[i + 1])}`
  }
  const end = path.at(-1)!
  return d + ` L${end.x} ${end.y}`
}

export function routeConnections(
  points: Record<string, Point>,
  pairs: [string, string][],
): Map<string, string> {
  const routes = new Map<string, string>()
  if (!pairs.length) return routes
  const all = Object.values(points).map(obstacle)
  const used = new Set<Point>()
  for (const [from, to] of pairs) {
    const a = points[from]
    const b = points[to]
    if (!a || !b || (a.x === b.x && a.y === b.y)) continue
    const boxes = all.filter(({ center }) => center !== a && center !== b)
    if (clearCurve(a, b, boxes)) continue
    const path = detour(a, b, boxes, used)
    if (!path) continue
    for (const p of path) used.add(p)
    spread(path, boxes)
    routes.set(from + '/' + to, rounded(path))
  }
  return routes
}
