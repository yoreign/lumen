import { latest } from './recentNotes'
import { useMemo } from 'react'
import { indexIdeas } from './links'
import { deskMap } from './deskMap'
import { color } from './context'
import type { Note } from './types'
export function MiniMap({ notes }: { notes: Note[] }) {
  const { byId, edges } = indexIdeas(notes)
  const list = useMemo(() => {
    const ideas = [...byId.values()]
    return ideas.length > 28 ? latest(ideas, 28) : ideas
  }, [byId])
  const nodes = useMemo(() => deskMap(list), [list])
  if (!list.length) return <span className="muted">Connect your first main notes</span>
  return (
    <svg viewBox="0 0 420 246" aria-hidden="true">
      {edges.map(([a, b]) => {
        const start = nodes.get(a)
        const end = nodes.get(b)
        return (
          start &&
          end && (
            <line
              key={a + '/' + b}
              stroke="light-dark(#c9c9bf,#5b696e)"
              strokeWidth="1.1"
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
            />
          )
        )
      })}
      {list.map((n) => {
        const { x, y, main } = nodes.get(n.id)!
        const c = color(n.tags[0])
        return (
          <g transform={`translate(${x} ${y})`} key={n.id}>
            {main && <circle r="17" fill={c} opacity=".17" />}
            <circle r={main ? 10 : 5} fill={c} stroke="var(--paper)" strokeWidth="1.5" />
            {main && (
              <foreignObject x="-92" y="-38" width="184" height="20">
                <div className="truncate" dir="auto">
                  {n.title}
                </div>
              </foreignObject>
            )}
          </g>
        )
      })}
    </svg>
  )
}
