import { useId, useMemo, type ReactNode } from 'react'
import { phoneLink } from './layout'
import { routeConnections } from './atlasRoutes'
import type { Point } from './types'

type Props = {
  edges: [string, string][]
  maps: ReadonlyMap<string, unknown>
  predecessors: ReadonlyMap<string, string>
  points: Record<string, Point>
  current: string
  path: Map<string, number>
  colors: Map<string, string>
  tree: boolean
  narrow: boolean
  dragging: boolean
}

function isActive(a: string, b: string, current: string, path: Map<string, number>) {
  return path.size
    ? path.has(a) && path.has(b) && Math.abs(path.get(a)! - path.get(b)!) === 1
    : a === current || b === current
}

export function MapEdges({
  edges,
  points,
  current,
  path,
  colors,
  tree,
  narrow,
  dragging,
  maps,
  predecessors,
}: Props) {
  const marker = useId()
  const routes = useMemo(() => {
    if (narrow || tree || dragging) return
    return routeConnections(
      points,
      edges.filter(([a, b]) => isActive(a, b, current, path)),
    )
  }, [points, edges, current, path, narrow, tree, dragging])
  const strong = 'var(--edge-active,light-dark(#c0714c,#ffbb90))'
  const dim = narrow
    ? 'var(--edge-muted,light-dark(#d6d5cd,#445458))'
    : 'var(--edge-muted,light-dark(#c9c9c2,#5a6a72))'
  const rest: ReactNode[] = []
  const selected: ReactNode[] = []
  edges.forEach(([a, b], i) => {
    const direct = isActive(a, b, current, path)
    const membership = maps.has(a) || maps.has(b)
    const original = predecessors.get(a) === b || predecessors.get(b) === a
    const s = points[a],
      t = points[b]
    const lane = direct ? 0 : (i % 2 ? 1 : -1) * (5 + (i % 3))
    const phone = narrow && phoneLink(s, t, tree, lane)
    const mid = (s.x + t.x) / 2
    const stroke = tree && !(phone && direct) ? colors.get(b) : direct ? strong : dim
    const dot = phone && direct ? 'url(#' + marker + ')' : undefined
    const layer = direct ? selected : rest
    layer.push(
      <path
        key={a + '/' + b}
        className={direct ? 'selected-edge' : undefined}
        data-kind={membership ? 'membership' : original ? 'branch' : 'link'}
        strokeDasharray={membership ? '6 5' : undefined}
        data-from={a}
        data-to={b}
        fill="none"
        d={
          phone ||
          routes?.get(a + '/' + b) ||
          `M${s.x} ${s.y} C${mid} ${s.y} ${mid} ${t.y} ${t.x} ${t.y}`
        }
        stroke={stroke}
        strokeWidth={original ? (direct ? 4 : 3) : tree ? 3 : direct ? 2.5 : 1.5}
        markerStart={tree ? undefined : dot}
        markerEnd={dot}
      />,
    )
  })
  return (
    <svg aria-hidden="true" width={1} height={1} style={{ overflow: 'visible', position: 'absolute' }}>
      {narrow && (
        <defs>
          <marker
            id={marker}
            markerUnits="userSpaceOnUse"
            markerWidth="9"
            markerHeight="9"
            refX="4.5"
            refY="4.5"
          >
            <circle cx="4.5" cy="4.5" r="3.5" fill={strong} stroke="var(--paper)" strokeWidth="1.5" />
          </marker>
        </defs>
      )}
      {rest}
      {selected}
    </svg>
  )
}
