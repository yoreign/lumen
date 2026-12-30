import { AtlasMapPanel } from './maps/AtlasMapPanel'
import { connectionNodes, verifiedTrain } from './maps/connections'
import { mapLabel } from './maps/workspace'
import { TrainCoach } from './assistant/Coach'
import { AddressToggle } from './zettel/Placement'
import { useAddresses } from './zettel/useAddresses'
import { NoteMaps } from './maps/NoteMaps'
import { cardsForNotes, mapLimit } from './maps/model'
import { useStudyKeys } from './navigation/useStudyKeys'
import { LinkLabel, DescribeButton } from './LinkLabel'
import { searchDescriptions } from './descriptions'
import {
  useMemo,
  useEffect,
  useRef,
  useState,
  useLayoutEffect,
  type PointerEvent,
  type MouseEvent as MapClick,
} from 'react'
import {
  ArrowRight,
  ChevronRight,
  Brain,
  Image,
  Focus,
  GitBranch,
  Layers,
  Link2,
  Lightbulb,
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
import { setNoteLink } from './versions'
import { color, noteCard, useWorkspace, useSelectedNote } from './context'
import { indexIdeas, indexNotes, wiki } from './links'
import { rankedMatches } from './search'
import { PageButtons, Paged } from './Paged'
import { MapEdges } from './MapEdges'
import { Overview, hitNote, nearby, type Camera } from './Overview'
import {
  branches,
  originalBranches,
  portrait,
  layout,
  shortestPath,
  networkLimit,
  stepToward,
} from './layout'
import { canPractice } from './recall/scheduler'
import { editable } from './utils'
import './map.css'

const compactMap = '(max-width: 750px), (max-width: 960px) and (max-height: 500px)'
const origin = { x: 0, y: 0, z: 1 }
const noPath: string[] = []
export default function Atlas() {
  const { data, write, openNote, edit, card, go, id, active, review, toast, show } = useWorkspace()
  const { positions } = data
  const {
    main: notes,
    maps,
    nodes,
    members,
    byNode,
    predecessors,
  } = useMemo(() => connectionNodes(data.notes, data.boards), [data.notes, data.boards])
  const [showIDs] = useAddresses()
  const [trains, setTrains] = useState(false)
  const [selectedMap, setSelectedMap] = useState('')
  const mapId = selectedMap || (!notes.length ? nodes[0]?.id : '')
  const board = maps.get(mapId)
  const [selection, select] = useState(id || notes[0]?.id)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const [branch, setBranch] = useState(0)
  const [box, setBox] = useState({ width: 0, height: 0 })
  function search(value: string) {
    setQuery(value)
    setCursor(0)
  }
  const detail = useRef<HTMLElement>(null)
  const memberHeading = useRef<HTMLHeadingElement>(null)
  const openedMember = useRef(false)
  const [panel, setPanel] = useState(() => !matchMedia(compactMap).matches)
  const [mode, setMode] = useState<'link' | 'path' | null>(null)
  const [route, setPath] = useState<string[]>([])
  const train = useMemo(() => verifiedTrain(data.notes, route), [data.notes, route])
  const path = train ? route : noPath
  const [local, setLocal] = useState(false)
  const [narrow, setNarrow] = useState(() => matchMedia(compactMap).matches)
  const [tree, setTree] = useState(notes.length > networkLimit && !maps.size)
  const [treePins, setTreePins] = useState<Record<string, Point>>({})
  const fingers = useRef(new Map<number, Point>())
  const pinch = useRef<{ distance: number; mid: Point; camera: Camera } | null>(null)
  useEffect(() => {
    const media = matchMedia(compactMap)
    const onChange = () => setNarrow(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  const [cam, move] = useState<Camera>(origin)
  const [drag, setDrag] = useState<{ id: string; point: Point }>()
  const canvas = useRef<HTMLDivElement>(null)
  const start = useRef<{
    pointerId: number
    x: number
    y: number
    id?: string
    point: Point
    dragged: boolean
  } | null>(null)
  const { byId, adjacent, edges } = indexIdeas(data.notes)
  const current = byId.get(selection) ?? notes[0]
  const focused = board ? byNode.get(mapId)! : current
  useSelectedNote(board ? undefined : current?.id)
  useLayoutEffect(() => {
    detail.current?.scrollTo(0, 0)
    // Opening a member replaces its button. Keep focus in this panel so
    // the next Tab reaches the main note controls instead of the app bar.
    if (openedMember.current) {
      openedMember.current = false
      memberHeading.current?.focus({ preventScroll: true })
    }
  }, [focused?.id])
  const neighbors = adjacent.get(current?.id) ?? new Set<string>()
  const outline = useMemo(
    () =>
      tree && current
        ? (trains ? originalBranches : branches)(data.notes, current.id, branch, narrow)
        : undefined,
    [tree, trains, data.notes, current?.id, branch, narrow],
  )
  const list = useMemo(
    () =>
      outline
        ? notes.filter((n) => outline.points[n.id])
        : local
          ? notes.filter((n) => n === current || neighbors.has(n.id))
          : nodes,
    [notes, nodes, outline, local, local && current],
  )
  const visibleEdges = useMemo(() => {
    if (outline) return outline.edges
    if (!local) return [...edges, ...members]
    const ids = new Set(list.map((n) => n.id))
    return edges.filter(([a, b]) => ids.has(a) && ids.has(b))
  }, [outline, local, list, edges, members])
  const colors = useMemo(() => new Map(nodes.map((n) => [n.id, color(n.tags[0])])), [nodes])
  const large = list.length > networkLimit
  const labels = !large || cam.z >= 0.46
  const minZoom = large ? 0.002 : 0.1
  const base = useMemo(
    () =>
      outline
        ? { ...outline.points, ...treePins }
        : narrow
          ? portrait(list, positions, visibleEdges)
          : layout(list, positions, visibleEdges),
    [list, positions, narrow, outline, treePins, visibleEdges],
  )
  const pathIndex = useMemo(() => new Map(path.map((id, i) => [id, i])), [path])
  const details = useMemo(
    () => (path.length ? path : [...neighbors]).map((k) => byId.get(k)).filter((m): m is Note => !!m),
    [byId, path, neighbors],
  )
  const arranged = tree ? treePins : positions
  const resetView = useRef(false)
  useLayoutEffect(() => {
    if (resetView.current) {
      resetView.current = false
      fit()
    }
  }, [base])
  const points = drag ? { ...base, [drag.id]: drag.point } : base
  const displayed = !large
    ? list
    : labels
      ? list.filter((n) => nearby(points[n.id], cam, box) || drag?.id === n.id)
      : []
  const results = useMemo(() => {
    const choices = tree || local || mode ? notes : nodes
    if (!query) return choices
    const ranked = rankedMatches<Note>(query)
    for (const n of choices)
      ranked.add(
        n.address === query.trim() ? n.address : n.title,
        () => [n.address, n.tags.join(' '), searchDescriptions(n)].join(' '),
        () => n,
      )
    return ranked.results()
  }, [query, notes, nodes, tree, local, mode])
  const matches = useMemo(
    () => (query ? new Set(results.map((n) => n.id)) : undefined),
    [query, results],
  )
  const jumping = useRef<string | null>(null)
  function fit() {
    frame()
  }
  function frame(focus?: Note) {
    jumping.current = null
    const el = canvas.current
    if (!el || !list.length) return
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity
    for (const { id } of list) {
      const { x, y } = base[id]
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    const paging = narrow && outline && outline.pages > 1 ? 42 : 0
    const space = el.clientHeight - 122 - paging
    const overview = Math.max(
      minZoom,
      Math.min(1.15, (el.clientWidth - 30) / (right - left + 178), space / (bottom - top + 90)),
    )
    // On a phone the detail sheet can leave less than 300px for the map.
    // Frame a readable neighborhood around the selected note. Fit still
    // explicitly zooms all the way out to show the entire graph.
    const target = focus && base[focus.id]
    const firstRow = narrow && tree ? Math.max(0.56, (space - 6) / 190) : 1
    const z = target ? Math.max(overview, Math.min(1, firstRow, (el.clientWidth - 18) / 344)) : overview
    function offset(low: number, high: number, span: number, target?: number) {
      const available = Math.max(0, span / 2)
      if (target === undefined || (high - low) * z <= 2 * available) return (-(low + high) * z) / 2
      return -Math.min(high * z - available, Math.max(low * z + available, target * z))
    }
    move({
      x:
        narrow && tree && target
          ? -target.x * z
          : offset(left, right, el.clientWidth - 174 * z - 12, target?.x),
      y: offset(top, bottom, space - 90 * z, target?.y) + 5 + paging / 2,
      z,
    })
  }
  useLayoutEffect(() => {
    function resize() {
      const el = canvas.current
      if (!el) return
      const width = el.clientWidth,
        height = el.clientHeight
      setBox((old) => (old.width === width && old.height === height ? old : { width, height }))
      if (jumping.current && large && focused?.id === jumping.current) center(focused)
      else frame(narrow && (!large || panel) ? focused : undefined)
    }
    const ob = new ResizeObserver(resize)
    if (canvas.current) ob.observe(canvas.current)
    resize()
    return () => ob.disconnect()
  }, [panel, narrow, list, narrow && focused?.id])
  function zoom(factor: number, cx = 0, cy = 0) {
    move((c) => {
      const z = Math.max(minZoom, Math.min(2.8, c.z * factor))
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
    if (maps.has(n.id)) {
      if (mode) return toast('Choose a main note. Dashed lines only show map membership.')
      setPath([])
      setPanel(true)
      setSelectedMap(n.id)
      if (focus) center(n)
      return
    }
    setSelectedMap('')
    if (mode && current === n) {
      toast('Choose a different main note.')
      return
    }
    if (mode && current && current !== n) {
      if (mode === 'path') {
        const steps = shortestPath(data.notes, current.id, n.id)
        setPath(steps)
        setMode(null)
        setPanel(true)
        fit()
        if (!steps.length) toast('No train of thought yet. Try connecting these ideas.')
      } else {
        if (neighbors.has(n.id)) {
          toast('These main notes are already connected.')
        } else {
          write((d) => setNoteLink(d, current.id, n.id))
          toast('Main notes linked')
        }
        setMode(null)
      }
      return
    }
    setPath([])
    if (tree && current !== n) {
      setTreePins({})
      setBranch(0)
    }
    jumping.current = focus && !tree ? n.id : null
    select(n.id)
    setPanel(true)
    if (focus && !tree && !local) center(n)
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
  }, [minZoom])
  useStudyKeys(active, (e) => {
    if (editable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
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
    if (!focused) return
    if (!mode && e.key.startsWith('Arrow')) {
      e.preventDefault()
      const related = board ? new Set(board.structure.steps.map((s) => s.noteId)) : neighbors
      const target = stepToward(list, points, focused, e.key, e.shiftKey ? related : undefined)
      if (target) {
        if (e.target instanceof HTMLButtonElement) e.target.blur()
        choose(target, true)
      }
    }
    if (e.key === 'j' || e.key === 'k') {
      e.preventDefault()
      if (e.target instanceof HTMLButtonElement) e.target.blur()
      const order = mode || tree || (local && list.length < 2) ? notes : list
      const next =
        order[(order.indexOf(focused) + (e.key === 'j' ? 1 : -1) + order.length) % order.length]
      choose(next, true)
    }
    if (board) {
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) go('maps', board.id)
      return
    }
    if (!current) return
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) openNote(current.id)
    if (e.key === 'b') {
      e.preventDefault()
      if (!e.repeat) edit({ predecessor: current.id, tags: current.tags })
    }
    if (e.key === 'u') {
      e.preventDefault()
      if (!e.repeat) go('discover', current.id)
    }
    if (e.key === 'y') {
      e.preventDefault()
      const linked = indexNotes(data.notes).adjacent.get(current.id)
      if (linked && [...linked].some((id) => byId.has(id))) show({ kind: 'describe', from: current.id })
      else toast('Add a direct link between main notes before describing it.')
    }
    if (e.key === 't') {
      e.preventDefault()
      if (!e.repeat) show({ kind: 'placeOnMap', noteIds: [current.id] })
    }
    if (e.key === 'p') {
      e.preventDefault()
      show({ kind: 'pin', material: { noteId: current.id } })
    }
    if (e.key === 'c') {
      e.preventDefault()
      card(noteCard(current))
    }
    if (e.key === 'i' && !e.repeat) {
      e.preventDefault()
      if (neighbors.size) show({ kind: 'mapCard', id: current.id })
      else toast('Connect this idea to another main note first.')
    }
    if (e.key === 'q' && neighbors.size) {
      e.preventDefault()
      show({ kind: 'recallMap', id: current.id })
    }
    if (e.key === 'x') {
      e.preventDefault()
      challenge()
    }
    if (e.key === 'l' && notes.length > 1) arm('link')
  })
  const tap = useRef<{ id?: string } | null>(null)
  function begin(e: PointerEvent<HTMLDivElement>) {
    const secondFinger = e.pointerType === 'touch' && fingers.current.size === 1
    if (e.button !== 0 || pinch.current || (!secondFinger && (start.current || !e.isPrimary))) return
    tap.current = null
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
    const id = el.closest<HTMLElement>('[data-node]')?.dataset.node
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      id,
      point: id ? base[id] : cam,
      dragged: false,
    }
  }
  function pointer(e: PointerEvent<HTMLDivElement>) {
    const finger = fingers.current.has(e.pointerId)
    if (finger) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (finger && pinch.current && fingers.current.size === 2) {
      const [a, b] = Array.from(fingers.current.values())
      const { mid, distance, camera } = pinch.current
      const r = e.currentTarget.getBoundingClientRect()
      const cx = mid.x - r.left - r.width / 2,
        cy = mid.y - r.top - r.height / 2
      const z = Math.max(
        minZoom,
        Math.min(2.8, (camera.z * Math.hypot(a.x - b.x, a.y - b.y)) / distance),
      )
      move({
        z,
        x: cx + ((camera.x - cx) * z) / camera.z + (a.x + b.x) / 2 - mid.x,
        y: cy + ((camera.y - cy) * z) / camera.z + (a.y + b.y) / 2 - mid.y,
      })
      return
    }
    const s = start.current
    if (!s || s.pointerId !== e.pointerId) return
    const dx = e.clientX - s.x,
      dy = e.clientY - s.y
    if (!s.dragged && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 8 : 4)) return
    s.dragged = true
    if (!s.id) {
      move({ ...cam, x: s.point.x + dx, y: s.point.y + dy })
      return
    }
    const node = { id: s.id, point: { x: s.point.x + dx / cam.z, y: s.point.y + dy / cam.z } }
    setDrag(node)
    return node
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    if (fingers.current.delete(e.pointerId)) pinch.current = null
    const s = start.current
    if (!s || s.pointerId !== e.pointerId) return
    // A pen can finish between move samples, before React paints the last drag.
    const final = pointer(e)
    if (!s.dragged) tap.current = { id: s.id }
    else if (final && tree) setTreePins({ ...treePins, [final.id]: final.point })
    else if (final && !maps.has(final.id))
      write((d) => ({ ...d, positions: { ...d.positions, [final.id]: final.point } }))
    setDrag(undefined)
    start.current = null
  }
  function cancel(e: PointerEvent<HTMLDivElement>) {
    if (!fingers.current.has(e.pointerId) && e.pointerId !== start.current?.pointerId) return
    tap.current = null
    fingers.current.clear()
    pinch.current = null
    start.current = null
    setDrag(undefined)
  }
  // Opening the bottom sheet on pointerup can put its buttons under the
  // synthetic click generated by the very same tap. Consume the click first.
  function activate(e: MapClick<HTMLDivElement>) {
    const s = tap.current
    tap.current = null
    if (!s || !e.detail) return
    if (!labels) {
      const r = e.currentTarget.getBoundingClientRect()
      const n = hitNote(list, points, cam, {
        x: e.clientX - r.left - r.width / 2,
        y: e.clientY - r.top - r.height / 2,
      })
      if (n) choose(n, true)
      else if (!mode) zoom(2, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2)
    } else if (s.id) {
      const n = byNode.get(s.id)
      if (n) choose(n)
    } else {
      setMode(null)
      setPath([])
      if (narrow) setPanel(false)
    }
  }
  const showLevels =
    narrow &&
    !panel &&
    !query &&
    !!outline &&
    box.width < 740 &&
    box.height > 500 &&
    outline.edges.some(([from]) => from !== current.id) &&
    list.every((n) => (points[n.id].y + 46) * cam.z + cam.y < box.height / 2 - 115)
  const fullWidth =
    showLevels &&
    list.every((n) => Math.abs(points[n.id].x * cam.z + cam.x) + 76 * cam.z < box.width / 2)
  const selectedCards = useMemo(
    () => (current ? cardsForNotes(data, [current.id, ...neighbors]).filter((c) => canPractice(c)) : []),
    [neighbors, current, data.notes, data.cards],
  )
  function challenge() {
    if (notes.length > 1 && current)
      show({ kind: 'connection', left: current.id, right: path.length > 1 ? path.at(-1) : undefined })
  }
  function changeLayout(next: boolean, original = false) {
    setTrains(original)
    setSelectedMap('')
    if (tree === next && trains === original && !local && !mode && !path.length) {
      frame(narrow ? current : undefined)
      return
    }
    setTreePins({})
    setBranch(0)
    jumping.current = null
    setTree(next)
    setLocal(false)
    setMode(null)
    setPath([])
  }
  const arm = (next: 'link' | 'path') => {
    setTree(false)
    setTrains(false)
    setLocal(false)
    setPath([])
    jumping.current = null
    setMode(mode === next ? null : next)
    if (narrow) setPanel(false)
  }
  return (
    <div className="atlas">
      <div
        className="map-plane"
        ref={canvas}
        onPointerDown={begin}
        onPointerMove={pointer}
        onPointerUp={finish}
        onClick={activate}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        <div className="atlas-tools between">
          <div className="atlas-finder">
            <label className="field-search row">
              <Search size={16} />
              <input
                aria-label="Find in Connections"
                id="atlas-search"
                placeholder={narrow ? 'Title or ID…' : 'Find in Connections'}
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'Escape') {
                    search('')
                    e.currentTarget.blur()
                  }
                  if (query && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && results.length) {
                    e.preventDefault()
                    const size = Math.min(12, results.length)
                    const next = (cursor + (e.key === 'ArrowDown' ? 1 : -1) + size) % size
                    setCursor(next)
                    requestAnimationFrame(() =>
                      document
                        .querySelector('.atlas-picker [aria-current]')
                        ?.scrollIntoView({ block: 'nearest' }),
                    )
                  }
                  if (e.key === 'Enter' && results[cursor]) {
                    choose(results[cursor], true)
                    e.currentTarget.blur()
                  }
                }}
              />
            </label>
            {query && (
              <div className="atlas-picker panel">
                {results.slice(0, 12).map((n, i) => (
                  <button
                    key={n.id}
                    aria-current={i === cursor ? 'true' : undefined}
                    onClick={() => choose(n, true)}
                  >
                    {maps.has(n.id)
                      ? mapLabel(maps.get(n.id)!.structure.kind) + ' · '
                      : showIDs && n.address
                        ? n.address + ' · '
                        : ''}
                    {n.title}
                  </button>
                ))}
                {!results.length && <span>No matching ideas</span>}
              </div>
            )}
          </div>
          <div className="row">
            <div className="map-layout" role="group" aria-label="Map layout">
              <button
                disabled={!current}
                aria-label="Network layout"
                title="Show all connections"
                aria-pressed={!tree}
                onClick={() => changeLayout(false)}
              >
                <Waypoints size={16} /> <span>Network</span>
              </button>
              <button
                disabled={!current}
                aria-label="Mind map layout"
                title="Organize two levels around the selected note"
                aria-pressed={tree && !trains}
                onClick={() => changeLayout(true)}
              >
                <ListTree size={16} /> <span>Mind map</span>
              </button>
              <button
                disabled={!current}
                aria-label="Original branches"
                title="See where each main note began"
                aria-pressed={trains}
                onClick={() => changeLayout(true, true)}
              >
                <GitBranch size={16} /> <span>Branches</span>
              </button>
            </div>
            <button
              className="btn atlas-new"
              title="New main note"
              aria-label="New main note"
              onClick={() => edit()}
            >
              <Plus size={16} />
              <span>New main note</span>
            </button>
          </div>
        </div>
        {!query && outline && outline.pages > 1 && (
          <div className="map-floating map-paging">
            <PageButtons
              label="map branches"
              page={Math.min(branch, outline.pages - 1)}
              total={outline.pages}
              jump={(p) => {
                setTreePins({})
                setBranch(p)
              }}
            />
          </div>
        )}
        {large && (
          <Overview
            notes={list}
            points={points}
            colors={colors}
            edges={visibleEdges}
            cam={cam}
            box={box}
            current={focused.id}
            maps={maps}
            predecessors={predecessors}
            path={pathIndex}
            matches={matches}
            labels={labels}
          />
        )}
        {!nodes.length ? (
          <div className="atlas-blank empty-state">
            <Network size={46} />
            <h2>Start your mind map</h2>
            <p>Create a main note, then build on it to start a train of thought.</p>
            <button className="btn primary" onClick={() => edit()}>
              New main note
            </button>
          </div>
        ) : (
          <div className="map-window">
            <div
              className="map-world"
              style={{ transform: `translate(${cam.x}px,${cam.y}px) scale(${cam.z})` }}
            >
              {!large && (
                <MapEdges
                  edges={visibleEdges}
                  points={points}
                  current={focused.id}
                  maps={maps}
                  predecessors={predecessors}
                  path={pathIndex}
                  colors={colors}
                  tree={tree}
                  narrow={narrow}
                  dragging={!!drag}
                />
              )}
              {displayed.map((n) => (
                <button
                  key={n.id}
                  className={'atlas-node ' + (pathIndex.has(n.id) ? 'on-path' : '')}
                  aria-pressed={focused === n}
                  data-node={n.id}
                  data-kind={maps.get(n.id)?.structure.kind ?? 'main'}
                  aria-expanded={maps.has(n.id) ? board === maps.get(n.id) && panel : undefined}
                  data-connected={!board && neighbors.has(n.id) && !path.length ? true : undefined}
                  style={{
                    background:
                      focused !== n
                        ? 'color-mix(in srgb,' + colors.get(n.id) + ' 12%,var(--paper))'
                        : undefined,
                    borderColor: focused !== n ? colors.get(n.id) + '77' : undefined,
                    left: points[n.id].x,
                    top: points[n.id].y,
                    opacity: matches && !matches.has(n.id) ? 0.34 : 1,
                  }}
                  onClick={(e) => {
                    if (!e.detail) choose(n)
                  }}
                  onFocus={(e) => {
                    if (e.currentTarget.matches(':focus-visible') && !start.current) center(n)
                  }}
                >
                  {maps.has(n.id) ? (
                    maps.get(n.id)!.structure.kind === 'hub' ? (
                      <Waypoints size={16} />
                    ) : (
                      <Route size={16} />
                    )
                  ) : (
                    <i className="dot" style={{ background: color(n.tags[0]) }} />
                  )}
                  <span>
                    {maps.has(n.id) && <small>{mapLabel(maps.get(n.id)!.structure.kind)}</small>}
                    <span className="node-title">
                      {showIDs && n.address && <b>{n.address} · </b>}
                      {n.title}
                    </span>
                    {!board && neighbors.has(n.id) && <LinkLabel here={current} there={n} />}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        {showLevels && (
          <button
            className="btn map-floating map-levels"
            onClick={() => (fullWidth ? frame(current) : fit())}
          >
            {fullWidth ? <Focus size={16} /> : <Maximize2 size={16} />}
            {fullWidth ? 'Focus on direct links' : 'Show both levels'}
          </button>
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
          {focused && (
            <div className="row atlas-bottom-actions">
              {!board && neighbors.size > 0 && (
                <button
                  className="btn map-recall-launch"
                  title="Create a diagram flashcard (I)"
                  aria-keyshortcuts="I"
                  onClick={() => show({ kind: 'mapCard', id: current.id })}
                >
                  <Image size={17} /> <span>Diagram flashcard</span>
                  <kbd aria-hidden="true">I</kbd>
                </button>
              )}
              {!board && !!neighbors.size && (
                <button
                  className="btn map-recall-launch"
                  title="Recall map (Q)"
                  aria-keyshortcuts="Q"
                  onClick={() => show({ kind: 'recallMap', id: current.id })}
                >
                  <Brain size={17} />
                  <span>Recall map</span>
                  <kbd aria-hidden="true">Q</kbd>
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
      {board && panel && (
        <AtlasMapPanel
          key={board.id}
          board={board}
          close={() => {
            setSelectedMap('')
            setPanel(false)
          }}
          choose={(n) => {
            openedMember.current = true
            choose(n, true)
          }}
        />
      )}
      {!board && current && panel && (
        <aside ref={detail} className="atlas-panel stack">
          <div className="between">
            <div className="eyebrow">
              <Waypoints size={16} />
              Connections · {notes.length} {notes.length === 1 ? 'main note' : 'main notes'}
            </div>
            <button className="icon-btn" aria-label="Close note panel" onClick={() => setPanel(false)}>
              <X size={17} />
            </button>
          </div>
          <h1 ref={memberHeading} tabIndex={-1} aria-live="polite">
            {showIDs && current.address && <small>{current.address} · </small>}
            {current.title}
          </h1>
          <div className="between wrap atlas-identity">
            <AddressToggle />
            <small>Created {new Date(current.created).toLocaleDateString()}</small>
          </div>
          {current.predecessor && byId.has(current.predecessor) && (
            <button
              className="inline-action atlas-parent"
              onClick={() => choose(byId.get(current.predecessor!)!, true)}
            >
              <GitBranch size={15} />
              Continues from {byId.get(current.predecessor)!.title}
            </button>
          )}
          {trains && (
            <small className="muted">
              Original branches show which idea each main note grew from. Choose a response to keep
              following it.
            </small>
          )}
          <p>
            {current.body
              ? current.body.replace(wiki, '$1').replaceAll('**', '')
              : current.source?.quote}
          </p>
          <div className="between wrap">
            <button className="inline-action" onClick={() => openNote(current.id)}>
              Open main note <ArrowRight size={15} />
            </button>
            {notes.length > 1 && (
              <button
                className="inline-action"
                title="Find connections (U)"
                onClick={() => go('discover', current.id)}
              >
                <Lightbulb size={15} />
                Find connections
              </button>
            )}
          </div>
          <div className="atlas-actions">
            <button
              className="btn"
              title="Build on this idea (B)"
              onClick={() => edit({ predecessor: current.id, tags: current.tags })}
            >
              <GitBranch size={16} />
              Build on this idea
            </button>
            <button className="btn" disabled={notes.length < 2} onClick={() => arm('link')}>
              <Link2 size={16} />
              Connect
            </button>
            <button className="btn" disabled={notes.length < 2} onClick={() => arm('path')}>
              <Route size={16} />
              Follow train of thought
            </button>
            <button
              className="btn"
              aria-pressed={local}
              onClick={() => {
                setTree(false)
                setTrains(false)
                setLocal(!local)
                setMode(null)
                setPath([])
              }}
            >
              <Focus size={16} />
              {local ? 'All main notes' : 'Isolate'}
            </button>
          </div>
          {notes.length > 1 && (
            <button className="atlas-challenge" onClick={challenge}>
              <Waypoints size={17} />
              Explain a connection<kbd>X</kbd>
            </button>
          )}
          {train && <TrainCoach notes={train.steps} directions={train.directions} />}
          {path.length > 1 && path.length <= mapLimit && (
            <button
              className="btn"
              onClick={() => show({ kind: 'mapDetails', layout: 'train', noteIds: path })}
            >
              <Route size={16} />
              Create structure note
            </button>
          )}
          <NoteMaps noteId={current.id} />
          <div className="atlas-neighbors">
            <h3>
              {path.length
                ? 'Train of thought · ' + (path.length - 1) + (path.length === 2 ? ' step' : ' steps')
                : 'Connected main notes'}
            </h3>
            {outline?.clipped && (
              <p className="map-instruction">Select a branch to see its other connections.</p>
            )}
            {large && !labels && (
              <p className="map-instruction">
                Select a dot or search for an idea to zoom in. Use J and K to move between notes.
              </p>
            )}
            <Paged
              label={path.length ? 'path steps' : 'connected notes'}
              key={current.id + '-' + path.length}
              items={details}
            >
              {(m) => (
                <div className="row atlas-relation" key={m.id}>
                  <button className="grow" onClick={() => choose(m, true)}>
                    <i className="dot" style={{ background: color(m.tags[0]) }} />
                    <span className="grow">
                      <span className="truncate">
                        {showIDs && m.address && m.address + ' · '}
                        {m.title}
                      </span>
                      {!path.length &&
                        (m.predecessor === current.id || current.predecessor === m.id) && (
                          <small className="muted">
                            {m.predecessor === current.id ? 'Built on this idea' : 'Earlier idea'}
                          </small>
                        )}
                      {!path.length && <LinkLabel here={current} there={m} />}
                    </span>
                    {!!path.length && <ChevronRight size={15} />}
                  </button>
                  {!path.length && indexNotes(data.notes).adjacent.get(current.id)?.has(m.id) && (
                    <DescribeButton here={current} there={m} />
                  )}
                </div>
              )}
            </Paged>
            {!neighbors.size && (
              <p className="muted">
                {notes.length === 1
                  ? 'Choose Build on this idea to continue the train.'
                  : 'Connect this idea to another main note or add a branch.'}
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
                Create flashcard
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
