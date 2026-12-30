import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type CSSProperties } from 'react'
import { LocateFixed, Minus, Plus, Scan, Waypoints } from 'lucide-react'
import { color, useWorkspace } from '../context'
import { indexNotes } from '../links'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { editable } from '../utils'
import { cardWidth, cardHeight, curve, type Diagram as Plan, type Position } from './layout'
import type { MapBoard } from './workspace'

interface Camera {
  scale: number
  x: number
  y: number
}
type Box = { w: number; h: number }
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export default function Diagram({
  board,
  plan,
  selected,
  select,
}: {
  board: MapBoard
  plan: Plan
  selected: number
  select: (index: number) => void
}) {
  const { data, active, openNote } = useWorkspace()
  const notes = indexNotes(data.notes)
  const members = board.structure.steps
  const { center, edges, vertices, width, height } = plan
  const point = (index: number) => (index < 0 ? center! : vertices[index])
  const view = useRef<HTMLDivElement>(null)
  const pan = useRef<{ id: number; dx: number; dy: number } | undefined>(undefined)
  const [box, setBox] = useState<Box>({ w: 0, h: 0 })
  const [camera, setCamera] = useState<Camera>()
  const [links, setLinks] = useState(false)
  useLayoutEffect(() => {
    const target = view.current!
    const resize = () => setBox({ w: target.clientWidth, h: target.clientHeight })
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(target)
    return () => observer.disconnect()
  }, [])
  const selection = vertices[selected]
  const focusAt = ({ x, y }: Position, scale: number) => ({
    scale,
    x: box.w / 2 - x * scale,
    y: box.h / 2 - y * scale,
  })
  const fitScale = Math.max(0.01, Math.min(1.1, (box.w - 32) / width, (box.h - 28) / height))
  const overview = () => focusAt({ x: width / 2, y: height / 2 }, fitScale)
  function initialFrame() {
    if (fitScale >= 0.67 || !selection) return overview()
    // In a long train, centering the first or last idea can waste half the
    // pane. Fill that space with nearby steps, without pushing text offscreen.
    const scale = 0.93
    const axis = (viewport: number, size: number, coordinate: number) => {
      const spare = viewport - size * scale
      if (spare >= 28) return spare / 2
      return clamp(viewport / 2 - coordinate * scale, spare - 14, 14)
    }
    return { scale, x: axis(box.w, width, selection.x), y: axis(box.h, height, selection.y) }
  }
  const frame = camera ?? initialFrame()
  function focus() {
    if (selection) setCamera(focusAt(selection, 1))
  }
  function zoom(ratio: number) {
    const scale = clamp(frame.scale * ratio, Math.min(0.45, fitScale), 2)
    const x = (box.w / 2 - frame.x) / frame.scale
    const y = (box.h / 2 - frame.y) / frame.scale
    setCamera(focusAt({ x, y }, scale))
  }
  useStudyKeys(active, (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || editable(e.target)) return
    if (e.key === '=' || e.key === '+') {
      e.preventDefault()
      zoom(1.2)
    }
    if (e.key === '-') {
      e.preventDefault()
      zoom(1 / 1.2)
    }
    if (e.key === '0') {
      e.preventDefault()
      setCamera(overview())
    }
  })
  // Preserve a deliberate zoom. When the learner navigates by keyboard,
  // pan only far enough to bring the new selection back into the viewport.
  useLayoutEffect(() => {
    if (!camera || !selection || !box.w) return
    const { scale, x, y } = camera
    const px = selection.x * scale + x,
      py = selection.y * scale + y
    const marginX = Math.min(box.w / 2, (cardWidth * scale) / 2 + 20)
    const marginY = Math.min(box.h / 2, (cardHeight * scale) / 2 + 25)
    const dx = clamp(px, marginX, box.w - marginX) - px
    const dy = clamp(py, marginY, box.h - marginY) - py
    if (scale < 0.48) setCamera(focusAt(selection, 0.88))
    else if (dx || dy) setCamera({ scale, x: x + dx, y: y + dy })
  }, [selection, box])
  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary || (event.target as Element).closest('button')) return
    pan.current = { id: event.pointerId, dx: event.clientX - frame.x, dy: event.clientY - frame.y }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const p = pan.current
    if (!p || p.id !== event.pointerId) return
    setCamera({ ...frame, x: event.clientX - p.dx, y: event.clientY - p.dy })
  }
  const related = useMemo(() => {
    const adjacent = notes.adjacent.get(members[selected]?.noteId)
    return adjacent ? vertices.filter((v) => adjacent.has(members[v.index].noteId)) : []
  }, [notes, members, vertices, selected])
  const nodeStyle = (position: Position, tone?: string) =>
    ({
      left: position.x - cardWidth / 2,
      top: position.y - cardHeight / 2,
      width: cardWidth,
      height: cardHeight,
      '--vertex-color': tone,
    }) as CSSProperties
  return (
    <div className="map-stage">
      <div
        className="map-plane"
        ref={view}
        onPointerDown={down}
        onPointerMove={move}
        onLostPointerCapture={() => {
          pan.current = undefined
        }}
        role="group"
        aria-label="Map diagram"
      >
        {box.w > 0 && (
          <div
            className="map-world"
            style={{
              width,
              height,
              transform: 'translate(' + frame.x + 'px,' + frame.y + 'px) scale(' + frame.scale + ')',
            }}
          >
            <svg width={width} height={height} aria-hidden="true" className="map-lines">
              {edges.map(({ from, to, spine }) => (
                <path
                  key={to}
                  className={spine ? 'spine' : ''}
                  data-near={from === selected || to === selected}
                  d={curve(point(from), point(to))}
                />
              ))}
              {links &&
                selection &&
                related.map((v) => {
                  const bend = Math.min(
                    110,
                    Math.max(45, Math.hypot(v.x - selection.x, v.y - selection.y) * 0.15),
                  )
                  const x = (selection.x + v.x) / 2 + (Math.abs(selection.x - v.x) > 140 ? 0 : bend)
                  const y = (selection.y + v.y) / 2 - (Math.abs(selection.x - v.x) > 140 ? bend : 0)
                  return (
                    <path
                      key={'link-' + v.index}
                      className="live-tie"
                      d={
                        'M' +
                        selection.x +
                        ',' +
                        selection.y +
                        ' Q' +
                        x +
                        ',' +
                        y +
                        ' ' +
                        v.x +
                        ',' +
                        v.y
                      }
                    />
                  )
                })}
            </svg>
            {center && (
              <div className="map-vertex map-center" style={nodeStyle(center)}>
                <span>
                  <Waypoints size={15} /> Topic hub
                </span>
                <b>{board.title}</b>
              </div>
            )}
            {vertices.map((v) => {
              const note = notes.byId.get(members[v.index].noteId)
              const linked = links && related.includes(v)
              return (
                <button
                  key={members[v.index].noteId}
                  className="map-vertex"
                  title={note?.title ?? 'Note missing'}
                  tabIndex={selected === v.index ? 0 : -1}
                  aria-current={selected === v.index ? 'step' : undefined}
                  data-missing={!note}
                  data-linked={linked}
                  style={nodeStyle(v, color(note?.tags[0]))}
                  onClick={() => select(v.index)}
                  onDoubleClick={() => {
                    if (note) openNote(note.id)
                  }}
                >
                  <span>
                    <i />
                    {v.address}
                    <small className="truncate">{note?.tags[0] ?? ''}</small>
                  </span>
                  <b>{note?.title ?? 'Note missing'}</b>
                </button>
              )
            })}
          </div>
        )}
      </div>
      <div className="map-hud">
        <button
          className="tie-toggle"
          aria-pressed={links}
          title="Show existing links from the selected note within this map"
          onClick={() => setLinks(!links)}
        >
          <i />
          Links · {related.length}
        </button>
        <div className="map-zoom">
          <button aria-label="Center selected note" title="Center selected note" onClick={focus}>
            <LocateFixed size={17} />
          </button>
          <button aria-label="Zoom out" title="Zoom out (−)" onClick={() => zoom(1 / 1.2)}>
            <Minus size={17} />
          </button>
          <button aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoom(1.2)}>
            <Plus size={17} />
          </button>
          <button aria-label="Fit diagram" title="Fit diagram (0)" onClick={() => setCamera(overview())}>
            <Scan size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}
