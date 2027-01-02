import { passagePlace } from '../passages'
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  History,
  Link2Off,
  ListTree,
  Moon,
  Pencil,
  Plus,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSelectedNote, useWorkspace } from '../context'
import { afterSave } from '../drafts'
import { indexIdeas } from '../links'
import { useAddresses } from '../zettel/useAddresses'
import { sourcesOf } from '../zettel/references'
import { arrange, type Vertex } from '../maps/layout'
import { isMember } from '../maps/model'
import { enterMap, lastPair, lastStep, mapped, rememberStep, type MapBoard } from '../maps/workspace'
import { useStudyKeys } from '../navigation/useStudyKeys'
import type { Evidence, EvidenceLane, Note } from '../types'
import { editable } from '../utils'
import { addPin, getBoard, labels, lanes, pinLabel, putBoard, stepKey } from './model'
import './outline.css'

export function snippet(s: string) {
  return s
    .slice(0, 480)
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/(^|\n)#+\s+|\*\*|__/g, ' ')
    .trim()
}

// Only a named relationship belongs here. A step's separate placement
// reason stays above the note. Favor the pair chosen in Maps or Flow.
function Connections({
  boardId,
  index,
  addresses,
}: {
  boardId: string
  index: number
  addresses: Vertex[]
}) {
  const { data, store } = useWorkspace()
  const board = getBoard(data, boardId)
  if (!mapped(board) || board.hidden) return null
  const { byId, labels } = indexIdeas(data.notes)
  const { steps } = board.structure
  const note = byId.get(steps[index].noteId)
  if (!note) return null
  const pair = lastPair(store, board)
  const partner =
    pair?.member === note.id && pair.partner ? steps.findIndex((s) => s.noteId === pair.partner) : -1
  for (const other of partner < 0 ? [index + 1, index - 1] : [partner]) {
    const step = steps[other]
    const next = step && byId.get(step.noteId)
    if (!next) continue
    const lines = [false, true].map((incoming) => {
      const [a, b] = incoming ? [next, note] : [note, next]
      const link = labels.get(a.id + '/' + b.id)
      if (!link) return null
      const from = addresses[incoming ? other : index].address
      const to = addresses[incoming ? index : other].address
      const heading = 'Connection · ' + from + ' → ' + to
      const body = (
        <>
          <p>
            {a.title} <b>{link.label}</b> {b.title}
          </p>
          {link.reason && <p>{link.reason}</p>}
        </>
      )
      return a.title.length + b.title.length + link.label.length + (link.reason?.length ?? 0) > 280 ? (
        <details key={a.id}>
          <summary>{heading}</summary>
          {body}
        </details>
      ) : (
        <div key={a.id}>
          <span>{heading}</span>
          {body}
        </div>
      )
    })
    if (lines.some(Boolean))
      return (
        <div className="studio-connections" role="group" aria-label="Note relationships">
          {lines}
        </div>
      )
  }
  return null
}

function Preview({
  boardId,
  note,
  pin,
  index,
  addresses,
}: {
  boardId: string
  note: Note
  pin?: Evidence
  index: number
  addresses: Vertex[]
}) {
  const { data, store, write, show, toast, openNote, openSource } = useWorkspace()
  const [choosing, choose] = useState(false)
  const action = useRef<HTMLButtonElement>(null)
  const sources = sourcesOf(note)
  const excerpt = snippet(note.body || sources.find((s) => s.quote)?.quote || '')
  function close() {
    choose(false)
    action.current?.focus()
  }
  function add(lane: EvidenceLane) {
    const board = getBoard(store.snapshot().data, boardId)
    if (!board || board.hidden || !isMember(board, note.id)) return
    const next = addPin(board, { noteId: note.id }, lane)
    if (next !== board) {
      write((d) => putBoard(d, next))
      afterSave(store, () => toast('Added to ' + labels[lane]))
    }
    close()
  }
  return (
    <div
      className="studio-step-detail"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && choosing) {
          e.preventDefault()
          close()
        }
      }}
    >
      {excerpt && <p className="studio-snippet">{excerpt}</p>}
      {sources.map((source, i) => {
        const book = data.books.find((b) => b.id === source.bookId)
        return book ? (
          <button
            key={source.entryId ?? i}
            className="inline-action studio-step-source"
            onClick={() => openSource(source, 'preview')}
          >
            <BookOpen size={15} />
            <span className="sr-only">Read in context · </span>
            <span className="truncate">{book.title}</span>
            <span>· {passagePlace(source, book.format, 'short')}</span>
          </button>
        ) : (
          <small key={source.entryId ?? i} className="muted">
            Original book removed
          </small>
        )
      })}
      <Connections boardId={boardId} index={index} addresses={addresses} />
      <div className="row wrap studio-step-actions">
        <button className="inline-action" onClick={() => openNote(note.id)}>
          Open main note <ArrowUpRight size={15} />
        </button>
        <button
          ref={action}
          className="inline-action"
          aria-expanded={pin ? undefined : choosing}
          aria-label={pin ? 'Edit evidence · ' + labels[pin.lane] : undefined}
          data-lane={pin?.lane}
          onClick={() => (pin ? show({ kind: 'evidence', boardId, itemId: pin.id }) : choose(!choosing))}
        >
          {pin ? (
            <>
              <Pencil size={13} />
              {labels[pin.lane]}
            </>
          ) : (
            <>
              <Plus size={15} />
              Use as evidence
            </>
          )}
        </button>
      </div>
      {!pin && choosing && (
        <div className="studio-step-lanes" role="group" aria-label="Add note to evidence">
          {lanes.map((lane) => (
            <button key={lane} data-lane={lane} onClick={() => add(lane)}>
              {labels[lane]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Keep a selected claim with its heading. For a step taller than the
// viewport, ensure the heading still clears the sticky writing controls.
function revealStep(button: Element) {
  button.closest('li')?.scrollIntoView({ block: 'nearest' })
  button.scrollIntoView({ block: 'nearest' })
}

export default function Outline({
  board,
  gaps,
  missing,
}: {
  board: MapBoard
  gaps?: Set<string>
  missing?: Set<string>
}) {
  const w = useWorkspace()
  const { active, data, show, store } = w
  const { id, items, structure } = board
  const [shown] = useAddresses()
  const { steps, premise, kind } = structure
  const list = useRef<HTMLOListElement>(null)
  const [cursor, setCursor] = useState(() => ({ id: lastStep(store, board), expanded: true }))
  const index = Math.max(
    0,
    steps.findIndex((s) => s.noteId === cursor.id),
  )
  const current = steps[index]?.noteId
  const { byId } = indexIdeas(data.notes)
  useSelectedNote(current && byId.has(current) ? current : undefined)
  const addresses = useMemo(() => arrange(structure).vertices, [structure])
  const select = useCallback(
    (noteId: string, expanded: boolean) => {
      if (noteId !== current) rememberStep(store, id, noteId)
      setCursor({ id: noteId, expanded })
    },
    [id, store, current],
  )

  function move(pos: number) {
    select(steps[pos].noteId, true)
    const item = list.current?.children[pos]
    const button = item?.querySelector('button')
    button?.focus({ preventScroll: true })
    requestAnimationFrame(() => {
      if (!button || button !== document.activeElement) return
      revealStep(button)
    })
  }
  // Return from Atlas or Flow to the same part of a long argument.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const el = list.current
      if (
        el &&
        !el.firstElementChild?.hasAttribute('data-current') &&
        el.closest('.view-studio')?.scrollTop === 0 &&
        !editable(document.activeElement)
      ) {
        const button = el.querySelector('[aria-current]')
        if (button) revealStep(button)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  useStudyKeys(active, (e) => {
    if (!current || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || editable(e.target)) return
    const inside = e.target instanceof Element && list.current?.contains(e.target)
    if (
      e.key === 'j' ||
      e.key === 'k' ||
      (inside && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key))
    ) {
      e.preventDefault()
      const offset = e.key === 'j' || e.key === 'ArrowDown' ? 1 : -1
      move(
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? steps.length - 1
            : (index + offset + steps.length) % steps.length,
      )
    }
  })

  // Edits in the adjacent writer leave the step list and its controls intact.
  const rows = useMemo(() => {
    const pins = new Map(items.map((pin) => [pin.noteId, pin]))
    return steps.map(({ noteId, level = 0, reason }, i) => {
      const note = byId.get(noteId)
      const pin = pins.get(noteId)
      const absent = !note || missing?.has(noteId)
      const unlinked = gaps?.has(pin?.id ?? stepKey(noteId))
      const selected = noteId === current
      const expanded = selected && cursor.expanded
      return (
        <li
          key={noteId}
          aria-level={level + 1}
          data-current={selected || undefined}
          style={{ marginInlineStart: 'min(' + level * 22 + 'px,' + level * 4 + '%)' }}
        >
          <button
            className="studio-step"
            aria-current={selected ? 'step' : undefined}
            aria-expanded={expanded}
            tabIndex={selected ? 0 : -1}
            onClick={() => (expanded ? select(noteId, false) : move(i))}
          >
            <span className="studio-step-address">{addresses[i].address}</span>
            <span className="grow">
              <strong>
                {shown && note?.address && note.address + ' · '}
                {pinLabel(data, { noteId }) || 'Untitled main note'}
              </strong>
              {(absent || unlinked) && (
                <span className="row studio-citation">
                  <Link2Off size={14} />
                  {absent ? 'Note unavailable' : 'Note unlinked'}
                </span>
              )}
              {reason && <span className="studio-step-reason">{reason}</span>}
            </span>
            <ChevronDown size={16} />
          </button>
          {expanded &&
            (note ? (
              <Preview boardId={id} note={note} pin={pin} index={i} addresses={addresses} />
            ) : (
              <div className="studio-step-detail">
                <p className="muted">Restore this note from history or remove the step in Maps.</p>
                <button className="inline-action" onClick={() => show({ kind: 'history', id: noteId })}>
                  <History size={15} /> Note history
                </button>
              </div>
            ))}
        </li>
      )
    })
  }, [
    steps,
    items,
    byId,
    shown,
    addresses,
    id,
    missing,
    gaps,
    current,
    cursor.expanded,
    select,
    data.noteHistory,
    show,
  ])

  return (
    <section className="studio-outline" data-kind={kind} aria-label="Map outline">
      <div className="between wrap">
        <h3 className="row">
          <ListTree size={17} />
          Outline
        </h3>
        <div className="row wrap">
          {steps.filter((step) => byId.has(step.noteId)).length > 1 && (
            <button
              className="inline-action"
              title="Practice a pair from this map in Flow"
              onClick={() => w.go('bridge', id)}
            >
              <Moon size={15} /> Practice pair
            </button>
          )}
          <button className="inline-action" onClick={() => enterMap(w, id, current)}>
            Edit in Maps <ArrowUpRight size={15} />
          </button>
        </div>
      </div>
      {premise && <p className="studio-premise">{premise}</p>}
      {steps.length ? (
        <ol role="list" ref={list} aria-label="Map notes">
          {rows}
        </ol>
      ) : (
        <p className="muted">
          Choose Add main notes to start your outline. You can use any step as evidence later.
        </p>
      )}
    </section>
  )
}
