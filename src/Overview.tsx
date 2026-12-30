import { useLayoutEffect, useRef } from 'react'
import type { Note, Point } from './types'

export type Camera = Point & { z: number }
export type Viewport = { width: number; height: number }

// At the scale of a whole vault the node labels would be illegible. Render
// a point per idea and keep the cards for the visible region when zoomed in.
export function nearby(point: Point, cam: Camera, box: Viewport) {
  return (
    Math.abs(point.x * cam.z + cam.x) < box.width / 2 + 100 * cam.z &&
    Math.abs(point.y * cam.z + cam.y) < box.height / 2 + 60 * cam.z
  )
}

export function hitNote(notes: Note[], points: Record<string, Point>, cam: Camera, point: Point) {
  const { x, y } = point
  let closest: Note | undefined
  let limit = Math.max(9, 48 * cam.z) ** 2
  for (const n of notes) {
    const p = points[n.id]
    const distance = (p.x * cam.z + cam.x - x) ** 2 + (p.y * cam.z + cam.y - y) ** 2
    if (distance < limit) {
      closest = n
      limit = distance
    }
  }
  return closest
}

export function Overview({
  notes,
  points,
  colors,
  edges,
  maps,
  predecessors,
  cam,
  box,
  current,
  matches,
  path,
  labels,
}: {
  notes: Note[]
  points: Record<string, Point>
  colors: Map<string, string>
  edges: [string, string][]
  maps: ReadonlyMap<string, unknown>
  predecessors: ReadonlyMap<string, string>
  cam: Camera
  box: Viewport
  current: string
  matches: Set<string> | undefined
  path: Map<string, number>
  labels: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const el = canvas.current
    if (!el || !box.width || !box.height) return
    const context = el.getContext('2d')
    if (!context) return
    const ctx = context
    function draw() {
      if (!el) return
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.round(box.width * ratio),
        h = Math.round(box.height * ratio)
      if (el.width !== w || el.height !== h) {
        el.width = w
        el.height = h
      }
      ctx.resetTransform()
      ctx.clearRect(0, 0, w, h)
      ctx.scale(ratio, ratio)
      ctx.translate(box.width / 2 + cam.x, box.height / 2 + cam.y)
      const theme = document.documentElement.dataset.appearance
      const [muted, emph] =
        theme === 'moonlight'
          ? ['#94b7df', '#ffdb96']
          : theme === 'night'
            ? ['#91a8ba', '#ffbb90']
            : ['#797a75', '#bb5731']
      // Keep path and focus lines distinct from the background even on hubs.
      for (const strong of [false, true])
        for (const kind of ['membership', 'link', 'branch']) {
          ctx.beginPath()
          ctx.setLineDash(kind === 'membership' ? [5, 4] : [])
          ctx.strokeStyle = strong ? emph : muted
          ctx.lineWidth = (strong ? (labels ? 2.2 : 1.35) : 1) + (kind === 'branch' ? 1 : 0)
          ctx.globalAlpha = strong ? 0.88 : labels ? 0.43 : 0.21
          for (const [s, t] of edges) {
            const type =
              maps.has(s) || maps.has(t)
                ? 'membership'
                : predecessors.get(s) === t || predecessors.get(t) === s
                  ? 'branch'
                  : 'link'
            if (type !== kind) continue
            const a = points[s],
              b = points[t]
            if (!a || !b) continue
            const highlighted = path.size
              ? Math.abs((path.get(s) ?? NaN) - (path.get(t) ?? NaN)) === 1
              : s === current || t === current
            if (highlighted !== strong) continue
            const x1 = a.x * cam.z,
              y1 = a.y * cam.z,
              x2 = b.x * cam.z,
              y2 = b.y * cam.z
            if (
              Math.min(x1, x2) + cam.x > box.width / 2 ||
              Math.max(x1, x2) + cam.x < -box.width / 2 ||
              Math.min(y1, y2) + cam.y > box.height / 2 ||
              Math.max(y1, y2) + cam.y < -box.height / 2
            )
              continue
            const mid = (x1 + x2) / 2
            ctx.moveTo(x1, y1)
            ctx.bezierCurveTo(mid, y1, mid, y2, x2, y2)
          }
          ctx.stroke()
        }
      ctx.globalAlpha = 1
      if (labels) return
      const radius = Math.max(1.25, Math.min(13, 39 * cam.z))
      for (const { id } of notes) {
        const p = points[id]
        if (!nearby(p, cam, box)) continue
        const x = p.x * cam.z,
          y = p.y * cam.z
        const focus = id === current
        const bright = focus || path.has(id) || matches?.has(id)
        ctx.globalAlpha = !bright && (matches || path.size) ? 0.31 : 1
        ctx.beginPath()
        if (maps.has(id)) ctx.rect(x - radius, y - radius, 2 * radius, 2 * radius)
        else ctx.arc(x, y, bright ? Math.max(3.5, radius * 1.25) : radius, 0, 2 * Math.PI)
        ctx.fillStyle = bright ? emph : (colors.get(id) ?? muted)
        ctx.fill()
        if (focus) {
          ctx.beginPath()
          ctx.arc(x, y, Math.max(8, radius * 1.25 + 4), 0, 2 * Math.PI)
          ctx.strokeStyle = emph
          ctx.lineWidth = 2.5
          ctx.stroke()
        }
      }
      ctx.globalAlpha = 1
    }
    draw()
    const observer = new MutationObserver(draw)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-appearance'],
    })
    return () => observer.disconnect()
  }, [notes, points, colors, edges, cam, box, current, matches, path, labels, maps, predecessors])
  return <canvas ref={canvas} aria-hidden="true" className="atlas-overview" />
}
