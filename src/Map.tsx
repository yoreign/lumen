import { useMemo, useEffect, useRef, useState, useLayoutEffect, type PointerEvent } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Crosshair,
  Expand,
  FileText,
  Focus,
  GitBranch,
  Layers,
  Link2,
  Maximize2,
  Minus,
  Moon,
  Network,
  PanelRight,
  Plus,
  RotateCcw,
  Route,
  Search,
  Shrink,
  Unlink,
  Waypoints,
  X,
} from 'lucide-react'
import type { Note, Point } from './types'
import { byDate, color, noteCard, replace, useWorkspace } from './context'
import { graph, normalize, related } from './links'
import { layout, shortestPath } from './layout'
import { editable } from './utils'
import './map.css'

export function MiniMap({ notes }: { notes: Note[] }) {
  const list = notes.slice(0, 28)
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
              ][group] ?? [150, 123])
        const j = list.slice(0, i).filter((m) => m.tags[0] === n.tags[0]).length
        const a = j * 2.4 + group * 2 + 1.5
        const rad = 38 + 13 * (j % 5)
        return [
          n.id,
          {
            x: j ? x + Math.cos(a) * rad : x,
            y: j ? y + Math.sin(a) * rad * 0.78 : y,
            main: j === 0,
            c: color(n.tags[0]),
          },
        ]
      }),
    )
  }, [notes])
  if (!notes.length) return <span className="muted">Connect your first notes</span>
  const edges = graph(list)
  return (
    <svg viewBox="0 0 420 246" aria-hidden="true">
      {edges.map(([a, b]) => (
        <line
          key={a + b}
          stroke="#c9c9bf"
          strokeWidth="1.1"
          x1={nodes[a].x}
          y1={nodes[a].y}
          x2={nodes[b].x}
          y2={nodes[b].y}
        />
      ))}
      {list.map((n) => {
        const { x, y, c, main } = nodes[n.id]
        return (
          <g transform={`translate(${x} ${y})`} key={n.id}>
            {main && <circle r="17" fill={c} opacity=".17" />}
            <circle r={main ? 10 : 5} fill={c} stroke="#fff" strokeWidth="1.5" />
            {main && (
              <text
                fontSize="12"
                fontWeight="600"
                textAnchor="middle"
                y="-21"
                fill="#41453e"
                stroke="#fffefa"
                strokeWidth="4"
                paintOrder="stroke"
              >
                {(n.tags[0] || n.title).slice(0, 16)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

type Camera = Point & { z: number }
const origin = { x: 0, y: 0, z: 1 }
export default function Atlas() {
  const { data, write, openNote, edit, card, go, id, active, review, toast } = useWorkspace()
  const { notes, positions } = data
  const [selection, select] = useState(id || notes[0]?.id)
  const [query, search] = useState('')
  const [panel, setPanel] = useState(window.innerWidth > 750)
  const [mode, setMode] = useState<'link' | 'path' | null>(null)
  const [path, setPath] = useState<string[]>([])
  const [local, setLocal] = useState(false)
  const [cam, move] = useState<Camera>(origin)
  const [drag, setDrag] = useState<{ id: string; point: Point }>()
  const canvas = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number; id?: string; point: Point; dragged: boolean } | null>(
    null,
  )
  const current = notes.find((n) => n.id === selection) ?? notes[0]
  const edges = useMemo(() => graph(notes), [notes])
  const neighbors = new Set(edges.filter((p) => p.includes(current?.id)).flat())
  const list = local ? notes.filter((n) => n === current || neighbors.has(n.id)) : notes
  const base = useMemo(() => layout(notes, positions), [notes, positions])
  const resetView = useRef(false)
  useLayoutEffect(() => {
    if (resetView.current) {
      resetView.current = false
      fit()
    }
  }, [base])
  const points = drag ? { ...base, [drag.id]: drag.point } : base
  const results = notes.filter((n) =>
    normalize(n.title + ' ' + n.tags.join(' ')).includes(normalize(query)),
  )
  function fit() {
    const el = canvas.current
    if (!el || !list.length) return
    const xx = list.map((n) => base[n.id].x),
      yy = list.map((n) => base[n.id].y)
    const left = Math.min(...xx),
      right = Math.max(...xx),
      top = Math.min(...yy),
      bottom = Math.max(...yy)
    const z = Math.min(
      1.15,
      (el.clientWidth - 30) / (right - left + 178),
      (el.clientHeight - 122) / (bottom - top + 90),
    )
    move({ x: (-(left + right) * z) / 2, y: (-(top + bottom) * z) / 2 + 5, z: Math.max(0.12, z) })
  }
  useLayoutEffect(() => {
    const ob = new ResizeObserver(fit)
    if (canvas.current) ob.observe(canvas.current)
    fit()
    return () => ob.disconnect()
  }, [panel, local, notes, local && current?.id])
  function zoom(factor: number, cx = 0, cy = 0) {
    move((c) => {
      const z = Math.max(0.1, Math.min(2.8, c.z * factor))
      return { z, x: cx + ((c.x - cx) * z) / c.z, y: cy + ((c.y - cy) * z) / c.z }
    })
  }
  function center(n: Note) {
    const p = base[n.id]
    const z = Math.max(0.95, cam.z)
    move({ x: -p.x * z, y: -p.y * z, z })
  }
  function choose(n: Note, focus = false) {
    search('')
    if (mode && current && current !== n) {
      if (mode === 'path') {
        const steps = shortestPath(notes, current.id, n.id)
        setPath(steps)
        setMode(null)
        setPanel(true)
        fit()
        if (!steps.length) toast('No path yet. Try connecting these ideas.')
      } else {
        if (neighbors.has(n.id)) {
          toast('These notes are already connected.')
        } else {
          write((d) => ({
            ...d,
            notes: replace(d.notes, {
              ...current,
              links: [...current.links, n.id],
              updated: Date.now(),
            }),
          }))
          toast('Notes linked')
        }
        setMode(null)
      }
      return
    }
    setPath([])
    select(n.id)
    setPanel(true)
    if (focus) center(n)
  }
  useEffect(() => {
    const el = canvas.current!
    function scroll(e: WheelEvent) {
      if ((e.target as HTMLElement).closest('.atlas-tools,.atlas-picker')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoom(
        Math.exp(-e.deltaY * 0.0018),
        e.clientX - r.left - r.width / 2,
        e.clientY - r.top - r.height / 2,
      )
    }
    el.addEventListener('wheel', scroll, { passive: false })
    return () => el.removeEventListener('wheel', scroll)
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!active || editable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '/') {
        e.preventDefault()
        document.querySelector<HTMLInputElement>('#atlas-search')?.focus()
      }
      if (e.key === 'Escape') {
        setMode(null)
        setPath([])
        search('')
        setPanel(false)
      }
      if (e.key === '=' || e.key === '+') zoom(1.2)
      if (e.key === '-') zoom(1 / 1.2)
      if (e.key === '0') fit()
      if (!current) return
      if (e.key === 'j' || e.key === 'k') {
        const next = list[(list.indexOf(current) + (e.key === 'j' ? 1 : -1) + list.length) % list.length]
        choose(next, true)
      }
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) openNote(current.id)
      if (e.key === 'c') {
        e.preventDefault()
        card(noteCard(current))
      }
      if (e.key === 'l') {
        setLocal(false)
        setMode('link')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !e.isPrimary) return
    const el = e.target as HTMLElement
    if (el.closest('.atlas-tools,.map-floating,.atlas-blank')) return
    const id = el.closest<HTMLElement>('[data-node]')?.dataset.node
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, y: e.clientY, id, point: id ? base[id] : cam, dragged: false }
  }
  function pointer(e: PointerEvent<HTMLDivElement>) {
    const s = start.current
    if (!s || !e.isPrimary) return
    const dx = e.clientX - s.x,
      dy = e.clientY - s.y
    if (!s.dragged && Math.hypot(dx, dy) < 4) return
    s.dragged = true
    if (s.id) setDrag({ id: s.id, point: { x: s.point.x + dx / cam.z, y: s.point.y + dy / cam.z } })
    else move({ ...cam, x: s.point.x + dx, y: s.point.y + dy })
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    const s = start.current
    if (!s || !e.isPrimary) return
    if (s.id && !s.dragged) {
      const n = notes.find((n) => n.id === s.id)
      if (n) choose(n)
    } else if (drag) write((d) => ({ ...d, positions: { ...d.positions, [drag.id]: drag.point } }))
    else if (!s.dragged) {
      setMode(null)
      setPath([])
      if (window.innerWidth <= 750) setPanel(false)
    }
    setDrag(undefined)
    start.current = null
  }
  const selectedCards = data.cards.filter(
    (c) => c.noteId && (neighbors.has(c.noteId) || c.noteId === current?.id),
  )
  const arm = (next: 'link' | 'path') => {
    setLocal(false)
    setPath([])
    setMode(mode === next ? null : next)
    if (window.innerWidth <= 750) setPanel(false)
  }
  return (
    <div className="atlas">
      <div
        className="map-plane"
        ref={canvas}
        onPointerDown={begin}
        onPointerMove={pointer}
        onPointerUp={finish}
        onPointerCancel={() => {
          start.current = null
          setDrag(undefined)
        }}
      >
        <div className="atlas-tools between">
          <div className="atlas-finder">
            <label className="field-search row">
              <Search size={16} />
              <input
                aria-label="Find in map"
                id="atlas-search"
                placeholder="Find in map"
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    search('')
                    e.currentTarget.blur()
                  }
                  if (e.key === 'Enter' && results[0]) {
                    choose(results[0], true)
                    e.currentTarget.blur()
                  }
                }}
              />
            </label>
            {query && (
              <div className="atlas-picker panel">
                {results.slice(0, 12).map((n) => (
                  <button key={n.id} onClick={() => choose(n, true)}>
                    {n.title}
                  </button>
                ))}
                {!results.length && <span>No matching notes</span>}
              </div>
            )}
          </div>
          <button className="btn" title="New note" onClick={() => edit()}>
            <Plus size={16} />
            New note
          </button>
        </div>
        {!notes.length ? (
          <div className="atlas-blank empty-state">
            <Network size={46} />
            <h2>Start your mind map</h2>
            <p>Create an idea, then add branches to build a network of linked notes.</p>
            <button className="btn primary" onClick={() => edit()}>
              New note
            </button>
          </div>
        ) : (
          <div
            className="map-world"
            style={{ transform: `translate(${cam.x}px,${cam.y}px) scale(${cam.z})` }}
          >
            <svg
              aria-hidden="true"
              width={1}
              height={1}
              style={{ overflow: 'visible', position: 'absolute' }}
            >
              {edges.map(([a, b]) => {
                if (local && (!neighbors.has(a) || !neighbors.has(b))) return null
                const emph = path.length
                  ? path.includes(a) &&
                    path.includes(b) &&
                    Math.abs(path.indexOf(a) - path.indexOf(b)) === 1
                  : a === current.id || b === current.id
                const s = points[a],
                  t = points[b],
                  mid = (s.x + t.x) / 2
                return (
                  <path
                    key={a + b}
                    fill="none"
                    d={`M${s.x} ${s.y} C${mid} ${s.y} ${mid} ${t.y} ${t.x} ${t.y}`}
                    stroke={emph ? '#c0714c' : '#c9c9c2'}
                    strokeWidth={emph ? 2.5 : 1.5}
                  />
                )
              })}
            </svg>
            {list.map((n) => (
              <button
                key={n.id}
                className={'atlas-node ' + (path.includes(n.id) ? 'on-path' : '')}
                aria-pressed={current === n}
                data-node={n.id}
                style={{
                  left: points[n.id].x,
                  top: points[n.id].y,
                  opacity: query && !results.includes(n) ? 0.34 : 1,
                }}
                onClick={(e) => {
                  if (!e.detail) choose(n)
                }}
                onFocus={(e) => {
                  if (e.currentTarget.matches(':focus-visible') && !start.current) center(n)
                }}
              >
                <i className="dot" style={{ background: color(n.tags[0]) }} />
                <span>{n.title}</span>
              </button>
            ))}
          </div>
        )}
        {mode && (
          <button className="map-floating map-mode" onClick={() => setMode(null)}>
            {mode === 'link' ? 'Connect to another idea' : 'Select the destination'}
            <X size={16} />
          </button>
        )}
        <div className="map-floating map-bottom between">
          <div className="panel row zoom-controls">
            <button
              className="icon-btn"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => zoom(0.83)}
            >
              <Minus size={16} />
            </button>
            <button onClick={fit} title="Fit map">
              {Math.round(cam.z * 100)}%
            </button>
            <button className="icon-btn" title="Zoom in" aria-label="Zoom in" onClick={() => zoom(1.2)}>
              <Plus size={16} />
            </button>
            <button className="icon-btn" title="Fit to view" aria-label="Fit to view" onClick={fit}>
              <Maximize2 size={16} />
            </button>
            {Object.keys(positions).length > 0 && (
              <button
                className="icon-btn"
                title="Reset layout"
                aria-label="Reset layout"
                onClick={() => {
                  resetView.current = true
                  write((d) => ({ ...d, positions: {} }))
                }}
              >
                <RotateCcw size={16} />
              </button>
            )}
          </div>
          {current && (
            <button
              className="btn"
              title="Toggle note panel"
              aria-label="Toggle note panel"
              onClick={() => setPanel(!panel)}
            >
              <PanelRight size={17} />
            </button>
          )}
        </div>
      </div>
      {current && panel && (
        <aside className="atlas-panel stack">
          <div className="between">
            <div className="eyebrow">
              <Waypoints size={16} />
              Atlas · {notes.length} notes
            </div>
            <button className="icon-btn" aria-label="Close note panel" onClick={() => setPanel(false)}>
              <X size={17} />
            </button>
          </div>
          <h1>{current.title}</h1>
          <p>{(current.body || current.source?.quote || '').replaceAll('**', '')}</p>
          <button className="inline-action" onClick={() => openNote(current.id)}>
            Open note <ArrowRight size={15} />
          </button>
          <div className="atlas-actions">
            <button className="btn" onClick={() => edit({ links: [current.id], tags: current.tags })}>
              <GitBranch size={16} />
              Branch
            </button>
            <button className="btn" onClick={() => arm('link')}>
              <Link2 size={16} />
              Connect
            </button>
            <button className="btn" onClick={() => arm('path')}>
              <Route size={16} />
              Find path
            </button>
            <button
              className="btn"
              aria-pressed={local}
              onClick={() => {
                setLocal(!local)
                setMode(null)
                setPath([])
              }}
            >
              <Focus size={16} />
              {local ? 'All notes' : 'Isolate'}
            </button>
          </div>
          <div className="atlas-neighbors">
            <h3>{path.length ? 'Path · ' + (path.length - 1) + ' steps' : 'Connected notes'}</h3>
            {(path.length
              ? path.map((k) => notes.find((n) => n.id === k)!)
              : notes.filter((n) => neighbors.has(n.id) && n !== current)
            ).map((m) => (
              <button key={m.id} onClick={() => choose(m, true)}>
                <i className="dot" style={{ background: color(m.tags[0]) }} />
                <span className="grow truncate">{m.title}</span>
                <ChevronRight size={15} />
              </button>
            ))}
            {!neighbors.size && (
              <p className="muted">Connect this idea to another note or add a branch.</p>
            )}
          </div>
          <div className="stack atlas-study">
            {selectedCards.length > 0 ? (
              <button
                className="btn primary"
                onClick={() => review({ practice: true, ids: selectedCards.map((c) => c.id) })}
              >
                <Layers size={16} />
                Practice group · {selectedCards.length}
              </button>
            ) : (
              <button className="btn primary" onClick={() => card(noteCard(current))}>
                Make card
              </button>
            )}
            <button className="btn" onClick={() => go('flow', current.id)}>
              <Moon size={16} />
              Study in Flow
            </button>
          </div>
        </aside>
      )}
    </div>
  )
}
