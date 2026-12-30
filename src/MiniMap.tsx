import { latest } from './recentNotes'
import { useMemo } from 'react'
import { indexIdeas } from './links'
import { color } from './context'
import type { Note } from './types'
export function MiniMap({ notes }: { notes: Note[] }) {
  const { byId, edges } = indexIdeas(notes)
  const list = useMemo(() => {
    const ideas = [...byId.values()]
    return ideas.length > 28 ? latest(ideas, 28) : ideas
  }, [byId])
  const nodes = useMemo(() => {
    const groups = [...new Set(list.map((n) => n.tags[0]))]
    return Object.fromEntries(
      list.map((n, i) => {
        const group = groups.indexOf(n.tags[0])
        const [x, y] =
          groups.length === 1
            ? [210, 126]
            : ([
                [126, 137],
                [268, 83],
                [279, 176],
              ][group % 3] ?? [150, 123])
        const j = list.slice(0, i).filter((m) => m.tags[0] === n.tags[0]).length
        const a = j * 2.4 + group * 2 + 1.5
        const rad = 38 + 13 * (j % 5)
        return [
          n.id,
          {
            x: j || group > 2 ? x + Math.cos(a) * rad : x,
            y: j || group > 2 ? y + Math.sin(a) * rad * 0.78 : y,
            main: group < 3 && j === 0,
            c: color(n.tags[0]),
          },
        ]
      }),
    )
  }, [notes])
  if (!list.length) return <span className="muted">Connect your first main notes</span>
  return (
    <svg viewBox="0 0 420 246" aria-hidden="true">
      {edges.map(
        ([a, b]) =>
          nodes[a] &&
          nodes[b] && (
            <line
              key={a + '/' + b}
              stroke="light-dark(#c9c9bf,#5b696e)"
              strokeWidth="1.1"
              x1={nodes[a].x}
              y1={nodes[a].y}
              x2={nodes[b].x}
              y2={nodes[b].y}
            />
          ),
      )}
      {list.map((n) => {
        const { x, y, c, main } = nodes[n.id]
        return (
          <g transform={`translate(${x} ${y})`} key={n.id}>
            {main && <circle r="17" fill={c} opacity=".17" />}
            <circle r={main ? 10 : 5} fill={c} stroke="var(--paper)" strokeWidth="1.5" />
            {main && (
              <text
                fontSize="12"
                fontWeight="600"
                textAnchor="middle"
                y="-21"
                fill="light-dark(#41453e,#d6dadb)"
                stroke="var(--paper)"
                strokeWidth="4"
                paintOrder="stroke"
              >
                {n.title.slice(0, 16)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
