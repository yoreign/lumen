import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Download, Eye, EyeOff, Network, Shuffle } from 'lucide-react'
import { useWorkspace } from '../context'
import { decodeFigure } from '../figures'
import { descriptionFor } from '../descriptions'
import { indexNotes } from '../links'
import { NoteSelect } from '../NoteSelect'
import { maskStyle } from '../recall/masks'
import { download, editable, modifierKey, uid } from '../utils'
import { compose, draw, maskFor, maxBranches, questionFor, type Choice } from './diagram'
import './mapCard.css'

const modes = ['center', 'branch', 'relation'] as const
export default function MapCard({ id, hide }: { id: string; hide?: string }) {
  const { data } = useWorkspace()
  if (!indexNotes(data.notes).adjacent.get(id)?.size)
    return <p>Connect two ideas in Atlas to make a visual question.</p>
  return <Builder id={id} hide={hide} />
}
function Builder({ id, hide }: { id: string; hide?: string }) {
  const { data, card, toast } = useWorkspace()
  const { byId, adjacent } = indexNotes(data.notes)
  const origin = byId.get(id)!
  const connected = useMemo(
    () => Array.from(adjacent.get(id) ?? []).map((k) => byId.get(k)!),
    [id, byId, adjacent],
  )
  const described = useMemo(
    () => connected.filter((n) => descriptionFor(data.notes, id, n.id)),
    [data.notes, connected, id],
  )
  const [mode, pick] = useState<Choice>(hide ? 'branch' : 'center')
  const choice = mode === 'relation' && !described.length ? 'center' : mode
  const [subject, setSubject] = useState(hide)
  const [offset, move] = useState(0)
  const [reveal, check] = useState(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const { group, eligible } = useMemo(
    () => ({
      group: offset ? [...connected.slice(offset), ...connected.slice(0, offset)] : connected,
      eligible: choice === 'relation' ? described : connected,
    }),
    [choice, described, connected, offset],
  )
  const target = eligible.find((n) => n.id === subject) ?? eligible[0]
  const diagram = useMemo(
    () => compose(data.notes, origin, group, choice === 'center' ? undefined : target),
    [data.notes, origin, group, target, choice],
  )
  const mask = maskFor(diagram, choice, target)
  const { description, cue, front, back, noteId } = questionFor(diagram, choice, target)
  const scene = useRef<HTMLCanvasElement>(null)
  const image = useRef('')
  useLayoutEffect(() => {
    let live = true
    image.current = ''
    setReady(false)
    setFailed(false)
    document.fonts.ready.then(() => {
      if (!scene.current || !live) return
      try {
        draw(scene.current, diagram)
        setReady(true)
      } catch {
        setFailed(true)
      }
    })
    return () => {
      live = false
    }
  }, [diagram])
  function choose(kind: Choice) {
    if (kind === 'relation' && !described.length) return
    pick(kind)
    check(false)
  }
  function change(id: string) {
    setSubject(id)
    check(false)
  }
  function imageData() {
    if (!image.current && scene.current) image.current = scene.current.toDataURL('image/png')
    if (!image.current.startsWith('data:image/png;base64,')) throw Error()
    return image.current
  }
  function exportImage() {
    try {
      const title = origin.title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 64)
      download(decodeFigure(imageData()), title + ' - map.png')
    } catch {
      toast('Could not save this PNG. Please try again.')
    }
  }
  function next() {
    if (!ready || !scene.current) return
    try {
      card({
        noteId,
        source: byId.get(noteId)?.source,
        deck: 'Map recall',
        front,
        back,
        imageData: imageData(),
        figure: {
          id: 'fig-' + uid(),
          width: diagram.width,
          height: diagram.height,
          masks: [mask],
          description,
          cue,
        },
      })
    } catch {
      toast('Could not create this image. Please try again.')
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.isComposing || e.altKey) return
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        next()
        return
      }
      if (e.metaKey || e.ctrlKey || editable(e.target)) return
      if (['1', '2', '3'].includes(e.key)) {
        e.preventDefault()
        choose(modes[Number(e.key) - 1])
      } else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        check(!reveal)
      } else if ((e.key === 'j' || e.key === 'k') && choice !== 'center') {
        e.preventDefault()
        const i =
          (eligible.indexOf(target) + (e.key === 'j' ? 1 : -1) + eligible.length) % eligible.length
        change(eligible[i].id)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <section className="stack make-map-card">
      <div className="eyebrow">
        <Network size={16} />
        Atlas · Visual recall
      </div>
      <h2 data-initial-focus tabIndex={-1}>
        Make a map card
      </h2>
      <div className="map-hide" role="group" aria-label="Choose what to hide">
        {modes.map((m, i) => (
          <button
            key={m}
            disabled={m === 'relation' && !described.length}
            aria-pressed={choice === m}
            onClick={() => choose(m)}
          >
            {['Center', 'Branch', 'Relationship'][i]} <kbd aria-hidden="true">{i + 1}</kbd>
          </button>
        ))}
      </div>
      {choice !== 'center' && (
        <NoteSelect
          items={eligible}
          label={choice === 'relation' ? 'Relationship with' : 'Hidden branch'}
          choose={change}
          value={target}
        />
      )}
      <div className="map-card-scene">
        <canvas
          ref={scene}
          role="img"
          aria-label={reveal ? description : cue}
          style={{ aspectRatio: diagram.width + '/' + diagram.height }}
        />
        {ready && !reveal && (
          <span className="map-card-mask" aria-hidden="true" style={maskStyle(mask)}>
            ?
          </span>
        )}
      </div>
      {failed && (
        <p role="alert">This browser couldn’t draw a map. Open the note to make a text card.</p>
      )}
      <details className="map-card-text">
        <summary>Read map as text</summary>
        <p>{reveal ? description : cue}</p>
      </details>
      <div className="map-card-caption between wrap">
        <p className="grow" aria-live="polite">
          {reveal ? back : front}
        </p>
        <button className="btn" onClick={() => check(!reveal)}>
          {reveal ? <EyeOff size={15} /> : <Eye size={15} />}
          {reveal ? 'Hide answer' : 'Show answer'}
        </button>
      </div>
      <p className="muted">
        This card saves a snapshot. You can adjust the question, answer and mask in the editor.
        {!described.length ? ' To hide a relationship, describe a link in Atlas with Y.' : ''}
      </p>
      {connected.length > maxBranches && (
        <button
          className="inline-action"
          onClick={() => move(offset + maxBranches < connected.length ? offset + maxBranches : 0)}
        >
          <Shuffle size={15} />
          Show another group · {maxBranches} of {connected.length}
        </button>
      )}
      <div className="between wrap map-card-actions">
        <button className="inline-action" disabled={!ready} onClick={exportImage}>
          <Download size={15} />
          Save unmasked PNG
        </button>
        <button className="btn primary" disabled={!ready} onClick={next}>
          Open card editor <ArrowRight size={15} />
          <kbd aria-hidden="true">{modifierKey} ↵</kbd>
        </button>
      </div>
    </section>
  )
}
