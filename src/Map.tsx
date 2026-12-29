import { useMemo, useEffect, useRef, useState, useLayoutEffect, type PointerEvent } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Brain,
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
  ListTree,
  Waypoints,
  X,
} from 'lucide-react'
import type { Note, Point } from './types'
import { color, noteCard, replace, useWorkspace } from './context'
import { graph, normalize } from './links'
import { branches, portrait, layout, shortestPath } from './layout'
import { canPractice } from './recall/scheduler'
import { editable } from './utils'
import './map.css'

type Camera = Point & { z: number }
const origin = { x: 0, y: 0, z: 1 }
export default function Atlas() {
  const { data, write, openNote, edit, card, go, id, active, review, toast, show } = useWorkspace()
  const { notes, positions } = data
  const [selection, select] = useState(id || notes[0]?.id)
  const [query, search] = useState('')
  const [panel, setPanel] = useState(window.innerWidth > 750)
  const [mode, setMode] = useState<'link' | 'path' | null>(null)
  const [path, setPath] = useState<string[]>([])
  const [local, setLocal] = useState(false)
  const [narrow, setNarrow] = useState(window.innerWidth <= 750)
  const [tree, setTree] = useState(notes.length > 180)
  const [treePins, setTreePins] = useState<Record<string, Point>>({})
  const fingers = useRef(new Map<number, Point>())
  const pinch = useRef<{ distance: number; mid: Point; camera: Camera } | null>(null)
  useEffect(() => {
    const media = matchMedia('(max-width:750px)')
    const onChange = () => setNarrow(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  const [cam, move] = useState<Camera>(origin)
  const [drag, setDrag] = useState<{ id: string; point: Point }>()
  const canvas = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number; id?: string; point: Point; dragged: boolean } | null>(
    null,
  )
  const current = notes.find((n) => n.id === selection) ?? notes[0]
  const edges = useMemo(() => graph(notes), [notes])
  const neighbors = new Set(edges.filter((p) => p.includes(current?.id)).flat())
  const outline = useMemo(
    () => (tree && current ? branches(notes, current.id) : undefined),
    [tree, notes, current?.id],
  )
  const list = outline
    ? notes.filter((n) => outline.points[n.id])
    : local
      ? notes.filter((n) => n === current || neighbors.has(n.id))
      : notes
  const visibleEdges = outline?.edges ?? edges
  const colors = useMemo(() => new Map(notes.map((n) => [n.id, color(n.tags[0])])), [notes])
  const base = useMemo(
    () =>
      outline
        ? { ...outline.points, ...treePins }
        : narrow
          ? portrait(notes, positions)
          : layout(notes, positions),
    [notes, positions, narrow, outline, treePins],
  )
  const byId = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes])
  const arranged = tree ? treePins : positions
  const resetView = useRef(false)
  useLayoutEffect(() => {
    if (resetView.current) {
      resetView.current = false
      fit()
    }
  }, [base])
  const points = drag ? { ...base, [drag.id]: drag.point } : base
  const results = !query
    ? notes
    : notes.filter((n) => normalize(n.title + ' ' + n.tags.join(' ')).includes(normalize(query)))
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
  }, [panel, narrow, tree, local, notes, (local || tree) && current?.id])
  function zoom(factor: number, cx = 0, cy = 0) {
    move((c) => {
      const z = Math.max(0.1, Math.min(2.8, c.z * factor))
      return { z, x: cx + ((c.x - cx) * z) / c.z, y: cy + ((c.y - cy) * z) / c.z }
    })
  }
  function center(n: Note) {
    const p = base[n.id]
    if (!p) return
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
    if (tree && current !== n) setTreePins({})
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
        e.preventDefault()
        if (e.target instanceof HTMLButtonElement) e.target.blur()
        const order = tree || list.length < 2 ? notes : list
        const next =
          order[(order.indexOf(current) + (e.key === 'j' ? 1 : -1) + order.length) % order.length]
        choose(next, true)
      }
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) openNote(current.id)
      if (e.key === 'c') {
        e.preventDefault()
        card(noteCard(current))
      }
      if (e.key === 'q' && neighbors.size) {
        e.preventDefault()
        show({ kind: 'recallMap', id: current.id })
      }
      if (e.key === 'x') {
        e.preventDefault()
        challenge()
      }
      if (e.key === 'l' && notes.length > 1) {
        setTree(false)
        setLocal(false)
        setMode('link')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const el = e.target as HTMLElement
    if (el.closest('.atlas-tools,.map-floating,.atlas-blank')) return
    if (e.pointerType === 'touch') {
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (fingers.current.size === 2) {
        e.currentTarget.setPointerCapture(e.pointerId)
        const [a, b] = Array.from(fingers.current.values())
        pinch.current = {
          distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          camera: cam,
        }
        start.current = null
        setDrag(undefined)
        return
      }
    }
    if (!e.isPrimary) return
    const id = el.closest<HTMLElement>('[data-node]')?.dataset.node
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, y: e.clientY, id, point: id ? base[id] : cam, dragged: false }
  }
  function pointer(e: PointerEvent<HTMLDivElement>) {
    if (fingers.current.has(e.pointerId))
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && fingers.current.size === 2) {
      const [a, b] = Array.from(fingers.current.values())
      const { mid, distance, camera } = pinch.current
      const r = e.currentTarget.getBoundingClientRect()
      const cx = mid.x - r.left - r.width / 2,
        cy = mid.y - r.top - r.height / 2
      const z = Math.max(0.1, Math.min(2.8, (camera.z * Math.hypot(a.x - b.x, a.y - b.y)) / distance))
      move({
        z,
        x: cx + ((camera.x - cx) * z) / camera.z + (a.x + b.x) / 2 - mid.x,
        y: cy + ((camera.y - cy) * z) / camera.z + (a.y + b.y) / 2 - mid.y,
      })
      return
    }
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
    fingers.current.delete(e.pointerId)
    pinch.current = null
    const s = start.current
    if (!s || !e.isPrimary) return
    if (s.id && !s.dragged) {
      const n = notes.find((n) => n.id === s.id)
      if (n) choose(n)
    } else if (drag && tree) setTreePins({ ...treePins, [drag.id]: drag.point })
    else if (drag) write((d) => ({ ...d, positions: { ...d.positions, [drag.id]: drag.point } }))
    else if (!s.dragged) {
      setMode(null)
      setPath([])
      if (window.innerWidth <= 750) setPanel(false)
    }
    setDrag(undefined)
    start.current = null
  }
  const selectedCards = data.cards.filter(
    (c) => canPractice(c) && c.noteId && (neighbors.has(c.noteId) || c.noteId === current?.id),
  )
  function challenge() {
    if (notes.length > 1 && current)
      show({ kind: 'connection', left: current.id, right: path.length > 1 ? path.at(-1) : undefined })
  }
  const arm = (next: 'link' | 'path') => {
    setTree(false)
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
          fingers.current.clear()
          pinch.current = null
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
          <div className="row">
            <button
              className="btn map-layout"
              disabled={!current}
              title={tree ? 'Show all connections' : 'Organize two levels around the selected note'}
              aria-label={tree ? 'Network layout' : 'Mind map layout'}
              aria-pressed={tree}
              onClick={() => {
                setTreePins({})
                setTree(!tree)
                setLocal(false)
                setMode(null)
                setPath([])
              }}
            >
              {tree ? <Network size={17} /> : <ListTree size={17} />}
              <span>{tree ? 'Network' : 'Mind map'}</span>
            </button>
            <button className="btn" title="New note" onClick={() => edit()}>
              <Plus size={16} />
              New note
            </button>
          </div>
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
              {visibleEdges.map(([a, b]) => {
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
                    stroke={
                      tree
                        ? colors.get(b)
                        : emph
                          ? 'light-dark(#c0714c,#ffbb90)'
                          : 'light-dark(#c9c9c2,#5a6a72)'
                    }
                    strokeWidth={tree ? 3 : emph ? 2.5 : 1.5}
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
                  background:
                    current !== n
                      ? 'color-mix(in srgb,' + colors.get(n.id) + ' 12%,var(--paper))'
                      : undefined,
                  borderColor: current !== n ? colors.get(n.id) + '77' : undefined,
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
            {Object.keys(arranged).length > 0 && (
              <button
                className="icon-btn"
                title="Reset layout"
                aria-label="Reset layout"
                onClick={() => {
                  resetView.current = true
                  if (tree) setTreePins({})
                  else write((d) => ({ ...d, positions: {} }))
                }}
              >
                <RotateCcw size={16} />
              </button>
            )}
          </div>
          {current && (
            <div className="row atlas-bottom-actions">
              {!!neighbors.size && (
                <button
                  className="btn map-recall-launch"
                  title="Recall map (Q)"
                  aria-keyshortcuts="Q"
                  onClick={() => show({ kind: 'recallMap', id: current.id })}
                >
                  <Brain size={17} />
                  <span>Recall map</span>
                  <kbd>Q</kbd>
                </button>
              )}
              <button
                className="btn"
                title="Toggle note panel"
                aria-label="Toggle note panel"
                onClick={() => setPanel(!panel)}
              >
                <PanelRight size={17} />
              </button>
            </div>
          )}
        </div>
      </div>
      {current && panel && (
        <aside className="atlas-panel stack">
          <div className="between">
            <div className="eyebrow">
              <Waypoints size={16} />
              Atlas · {notes.length} {notes.length === 1 ? 'note' : 'notes'}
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
            <button className="btn" disabled={notes.length < 2} onClick={() => arm('link')}>
              <Link2 size={16} />
              Connect
            </button>
            <button className="btn" disabled={notes.length < 2} onClick={() => arm('path')}>
              <Route size={16} />
              Find path
            </button>
            <button
              className="btn"
              aria-pressed={local}
              onClick={() => {
                setTree(false)
                setLocal(!local)
                setMode(null)
                setPath([])
              }}
            >
              <Focus size={16} />
              {local ? 'All notes' : 'Isolate'}
            </button>
          </div>
          {notes.length > 1 && (
            <button className="atlas-challenge" onClick={challenge}>
              <Waypoints size={17} />
              Explain a connection<kbd>X</kbd>
            </button>
          )}
          <div className="atlas-neighbors">
            <h3>
              {path.length
                ? 'Path · ' + (path.length - 1) + (path.length === 2 ? ' step' : ' steps')
                : 'Connected notes'}
            </h3>
            {(path.length
              ? path.map((k) => byId.get(k)).filter((n): n is Note => !!n)
              : notes.filter((n) => neighbors.has(n.id) && n !== current)
            ).map((m) => (
              <button key={m.id} onClick={() => choose(m, true)}>
                <i className="dot" style={{ background: color(m.tags[0]) }} />
                <span className="grow truncate">{m.title}</span>
                <ChevronRight size={15} />
              </button>
            ))}
            {!neighbors.size && (
              <p className="muted">
                {notes.length === 1
                  ? 'Choose Branch to create a second note linked to this one.'
                  : 'Connect this idea to another note or add a branch.'}
              </p>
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
