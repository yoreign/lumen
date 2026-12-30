import { OutlineCoach } from '../assistant/Coach'
import { sourcesOf } from '../zettel/references'
import { useAddresses } from '../zettel/useAddresses'
import { afterSave } from '../drafts'
import { useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  Feather,
  History,
  GitBranch,
  ScanSearch,
  Layers,
  Link2,
  ListTree,
  Map as MapIcon,
  MessageSquareText,
  Moon,
  PenLine,
  Plus,
  Route,
  Settings2,
  Unlink,
  Waypoints,
} from 'lucide-react'
import { color, noteCard, useSelectedNote, useWorkspace } from '../context'
import { indexIdeas } from '../links'
import { Body, Citation } from '../Notes'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { getBoard, putBoard, pinLabel } from '../studio/model'
import { editable } from '../utils'
import { roleNames, roleOf } from '../zettel/roles'
import type { Structure } from '../types'
import { arrange } from './layout'
import { appendSteps, mapLimit, moveStep, removeStep } from './model'
import { mapped, lastPair, lastStep, mapLabel, rememberStep, type MapBoard } from './workspace'
import { useStudy } from './useStudy'
import MapIndex from './MapIndex'
import { HiddenBoard } from './HiddenBoard'
import Diagram from './Diagram'
import { StepLinks, useStepLinks } from './StepLinks'
import './maps.css'

type Move = Parameters<typeof moveStep>[2]
const movements = [
  ['ArrowUp', 'Move branch up', ArrowUp],
  ['ArrowDown', 'Move branch down', ArrowDown],
  ['ArrowLeft', 'Outdent branch', ArrowLeft],
  ['ArrowRight', 'Indent branch', ArrowRight],
] as const

function MapView({ board }: { board: MapBoard }) {
  const w = useWorkspace()
  const { data, write, show, store, go, openNote, openSource, card, active, toast } = w
  const { structure } = board
  const { steps, kind, premise } = structure
  const notes = indexIdeas(data.notes)
  const [shown] = useAddresses()
  const ids = useMemo(() => steps.map((s) => s.noteId), [steps])
  const removed = ids.filter((id) => !notes.byId.has(id)).length
  const { cards, study, due, available } = useStudy(board)
  const plan = useMemo(() => arrange(structure), [structure])
  const [, refresh] = useReducer((s: number) => s + 1, 0)
  const [outline, setOutline] = useState(() => matchMedia('(max-width: 650px)').matches)
  const list = useRef<HTMLDivElement>(null)
  const details = useRef<HTMLDivElement>(null)
  const selected = ids.indexOf(lastStep(store, board) ?? '')
  const step = steps[selected]
  const note = step && notes.byId.get(step.noteId)
  const links = useStepLinks(steps, note)
  const partner = links.outside ? undefined : links.target?.note.id
  useLayoutEffect(() => {
    // The Studio tab, W and Think all follow the same inspected pair.
    // Preserve a selected draft if this exact pair was already active.
    if (!note || !partner) return
    const pair = lastPair(store, board)
    if (pair?.member !== note.id || pair.partner !== partner)
      rememberStep(store, board.id, note.id, partner)
  }, [board, store, note, partner])
  const title = step && pinLabel(data, { noteId: step.noteId })
  const ready = ids.length - removed >= 2
  useSelectedNote(note?.id)
  function select(i: number) {
    if (i === selected || !steps[i]) return
    rememberStep(store, board.id, steps[i].noteId)
    refresh()
  }
  useLayoutEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [outline, selected])
  useLayoutEffect(() => {
    if (details.current) details.current.scrollTop = 0
  }, [links.open])
  function save(next: Structure) {
    if (next !== structure) write((d) => putBoard(d, { ...board, structure: next }))
  }
  function move(key: Move) {
    if (!step) return
    const changed = moveStep(structure, step.noteId, key)
    if (changed === structure) return toast('This branch cannot move any farther that way.')
    save(changed)
  }
  function remove() {
    if (!step) return
    show({
      kind: 'confirm',
      title: 'Remove this step?',
      label: 'Remove step',
      description:
        '“' +
        title +
        '” and its reason will leave this map. Any child branches move up a level. Your main notes, flashcards, evidence and links stay intact.',
      action: () => {
        const next = removeStep(structure, step.noteId)
        const adjacent = next.steps[Math.min(selected, next.steps.length - 1)]
        if (adjacent) rememberStep(store, board.id, adjacent.noteId)
        save(next)
      },
    })
  }
  function add() {
    if (steps.length >= mapLimit) return toast('This map already has ' + mapLimit + ' notes.')
    show({ kind: 'mapMembers', boardId: board.id })
  }
  function continueStep() {
    if (!note) return
    if (steps.length >= mapLimit) return toast('This map is full. Start a new map to continue there.')
    show({
      kind: 'note',
      mapId: board.id,
      continueFrom: note.id,
      draft: { role: 'main', predecessor: note.id },
    })
  }
  function ideas() {
    if (!note) return
    show({
      kind: 'mapIdeas',
      boardId: board.id,
      noteId: note.id,
      onLinked(id) {
        links.select(id)
        // The old Find connections control is removed when the inspector opens.
        // Return keyboard focus to the relationship the learner just chose.
        requestAnimationFrame(() => {
          const section = details.current?.querySelector<HTMLElement>('.step-links')
          section?.focus({ preventScroll: true })
          section?.querySelector('.step-note-actions')?.scrollIntoView({ block: 'nearest' })
        })
      },
    })
  }
  function edit() {
    show({ kind: 'mapDetails', boardId: board.id })
  }
  function reason() {
    if (step) show({ kind: 'mapReason', boardId: board.id, noteId: step.noteId })
  }
  function followLink() {
    if (!links.target) return
    if (links.target.index !== undefined) select(links.target.index)
    else openNote(links.target.note.id)
  }
  function addLink() {
    if (!links.outside || !links.target || steps.length >= mapLimit) return
    const target = links.target.note.id
    rememberStep(store, board.id, target, note?.id)
    write((d) => putBoard(d, appendSteps(board, [target])))
    links.toggle()
  }
  function think() {
    if (links.outside) return toast('Add the linked note to this map before thinking through the pair.')
    if (!ready) return toast('Choose at least two main notes to think through a connection.')
    go('bridge', board.id)
  }
  useStudyKeys(active, (e) => {
    if (editable(e.target) || e.ctrlKey || e.altKey || e.metaKey) return
    if (e.shiftKey && movements.some(([key]) => key === e.key)) {
      e.preventDefault()
      move(e.key as Move)
      return
    }
    if (links.target && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault()
      if (e.target instanceof HTMLButtonElement) e.target.blur()
      links.turn(e.key === 'ArrowLeft' ? -1 : 1)
      return
    }
    if (['j', 'k', 'ArrowDown', 'ArrowUp'].includes(e.key) && step) {
      e.preventDefault()
      if (e.target instanceof HTMLButtonElement) e.target.blur()
      select((selected + (['j', 'ArrowDown'].includes(e.key) ? 1 : -1) + steps.length) % steps.length)
      return
    }
    if (e.repeat) return
    switch (e.key) {
      case 'Enter':
        if (e.target instanceof HTMLButtonElement || !note) return
        if (e.shiftKey && links.outside) addLink()
        else if (links.target) followLink()
        else openNote(note.id)
        break
      case '/':
        add()
        break
      case 'Escape':
        if (links.open) links.toggle()
        else go('maps')
        break
      case 'r':
      case 'R':
        study(e.shiftKey)
        break
      case 'v':
        setOutline(!outline)
        break
      case 'l':
        if (note) links.toggle()
        break
      case 'c':
        if (note) card(noteCard(note))
        break
      case 'b':
        continueStep()
        break
      case 'u':
        ideas()
        break
      case 'y':
        reason()
        break
      case 'w':
        go('studio', board.id)
        break
      case 'f':
        think()
        break
      default:
        return
    }
    e.preventDefault()
  })
  const Icon = kind === 'hub' ? Waypoints : Route
  return (
    <div className="map-room" data-map-kind={kind}>
      <header className="map-heading">
        <div className="between wrap">
          <button className="inline-action" onClick={() => go('maps')}>
            <ChevronLeft size={16} />
            All maps
          </button>
          <div className="row map-tools">
            <button className="btn" title="Edit map" aria-label="Edit map" onClick={edit}>
              <Settings2 size={16} />
            </button>
            <button
              className="btn"
              onClick={think}
              disabled={!ready || links.outside}
              aria-keyshortcuts="F"
              title="Think through a pair in Flow (F)"
            >
              <Moon size={16} />
              Think
            </button>
            <button
              className="btn primary"
              aria-keyshortcuts="W"
              title="Write in Studio (W)"
              onClick={() => go('studio', board.id)}
            >
              <Feather size={16} />
              Write
            </button>
          </div>
        </div>
        <div className="map-title">
          <span className="eyebrow">
            <Icon size={15} />
            {mapLabel(kind)} · {steps.length} {steps.length === 1 ? 'main note' : 'main notes'}
            {removed ? ' · ' + removed + ' missing' : ''}
          </span>
          <h1>{board.title}</h1>
          {premise && <p>{premise}</p>}
          {kind === 'train' && (
            <div className="row wrap map-visibility">
              <label className="row">
                <input
                  type="checkbox"
                  checked={!!structure.showInConnections}
                  onChange={(e) => {
                    const visible = e.target.checked
                    save({ ...structure, showInConnections: visible })
                    afterSave(store, () =>
                      toast(
                        visible
                          ? 'Structure note shown in Connections'
                          : 'Structure note hidden from Connections',
                      ),
                    )
                  }}
                />
                Show in Connections
              </label>
              <small className="muted">Display this outline as one expandable item.</small>
            </div>
          )}
        </div>
      </header>
      <div className="map-toolbar between wrap">
        <div className="row">
          <div className="map-views" role="group" aria-label="Map view">
            <button aria-pressed={!outline} onClick={() => setOutline(false)}>
              <MapIcon size={15} />
              Diagram
            </button>
            <button aria-pressed={outline} onClick={() => setOutline(true)}>
              <ListTree size={15} />
              Outline
            </button>
          </div>
          <button
            className="inline-action"
            onClick={add}
            disabled={steps.length >= mapLimit}
            aria-keyshortcuts="/"
            title="Choose or write main notes (/)"
          >
            <Plus size={16} />
            Add main notes
          </button>
        </div>
        {(steps.length > 0 || cards.length > 0) && (
          <div className="row map-study">
            <button
              className="btn small-btn"
              aria-keyshortcuts="R"
              disabled={!due}
              title="Review due flashcards for main notes, their passages and the latest Studio synthesis (R)"
              onClick={() => study()}
            >
              <Layers size={15} />
              Review {due}
            </button>
            <button
              className="btn small-btn"
              aria-keyshortcuts="Shift+R"
              title="Practice map flashcards and the latest Studio synthesis without scheduling (Shift + R)"
              disabled={!available}
              onClick={() => study(true)}
            >
              Practice {available}
            </button>
          </div>
        )}
      </div>
      {!step ? (
        <div className="map-empty">
          <Icon size={33} />
          <h2>Choose your first main note</h2>
          <p>
            {kind === 'hub'
              ? 'What should someone see first when they come to this topic?'
              : 'Start with an observation, an example or a question. Add the next idea and explain why it follows.'}
          </p>
          <div className="row wrap">
            <button className="btn primary" onClick={add}>
              <Plus size={15} />
              Choose main notes
            </button>
            <button className="btn" onClick={() => show({ kind: 'note', mapId: board.id, draft: {} })}>
              <PenLine size={15} />
              Write a main note
            </button>
          </div>
        </div>
      ) : (
        <div className="map-panels">
          {outline ? (
            <div className="map-outline" ref={list} role="group" aria-label="Map outline">
              {steps.map((s, i) => {
                const n = notes.byId.get(s.noteId)
                return (
                  <button
                    key={s.noteId}
                    aria-current={selected === i ? 'step' : undefined}
                    data-related={links.open && links.indices.has(s.noteId)}
                    data-partner={links.target?.index === i}
                    tabIndex={selected === i ? 0 : -1}
                    onClick={() => select(i)}
                    onDoubleClick={() => n && openNote(n.id)}
                    style={{
                      marginInlineStart:
                        'min(' + (s.level ?? 0) * 22 + 'px,' + (s.level ?? 0) * 5 + '%)',
                    }}
                  >
                    <span className="map-address">{plan.vertices[i].address}</span>
                    <span>
                      <b>
                        {!n ? 'Missing · ' : ''}
                        {shown && n?.address && n.address + ' · '}
                        {pinLabel(data, { noteId: s.noteId })}
                      </b>
                      {s.reason && <small>{s.reason}</small>}
                    </span>
                    {n && <i className="dot" style={{ background: color(n.tags[0]) }} />}
                  </button>
                )
              })}
            </div>
          ) : (
            <Diagram board={board} plan={plan} selected={selected} select={select} links={links} />
          )}
          <aside className="map-inspector" aria-label="Selected step">
            <div className="step-control between">
              <div className="row">
                <button
                  className="icon-btn"
                  aria-label="Previous step"
                  title="Previous step (K)"
                  onClick={() => select((selected + ids.length - 1) % ids.length)}
                >
                  <ChevronLeft size={16} />
                </button>
                <span aria-live="polite">
                  {selected + 1} of {steps.length}
                </span>
                <button
                  className="icon-btn"
                  aria-label="Next step"
                  title="Next step (J)"
                  onClick={() => select((selected + 1) % ids.length)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              <div className="row">
                {movements.map(([key, label, Glyph]) => (
                  <button
                    className="icon-btn"
                    aria-keyshortcuts={'Shift+' + key}
                    aria-label={label}
                    title={label + ' · Shift + ' + key.slice(5)}
                    key={key}
                    disabled={moveStep(structure, step.noteId, key) === structure}
                    onClick={() => move(key)}
                  >
                    <Glyph size={16} />
                  </button>
                ))}
              </div>
            </div>
            <div className="step-content" key={step.noteId} ref={details}>
              <div className="between step-label">
                <span className="eyebrow">
                  {note ? roleNames[roleOf(note)] : 'Missing note'} · Step{' '}
                  {plan.vertices[selected].address}
                  {shown && note?.address && ' · ID ' + note.address}
                </span>
                {note && (outline || links.open) && (
                  <button
                    className="step-link-toggle"
                    aria-pressed={links.open}
                    aria-keyshortcuts="L"
                    title={links.open ? 'Show note details (L)' : 'Read links and backlinks (L)'}
                    onClick={links.toggle}
                  >
                    {links.open ? (
                      <>
                        <ArrowLeft size={14} /> Note details
                      </>
                    ) : (
                      <>
                        <Link2 size={14} /> Links · {links.items.length}
                      </>
                    )}
                  </button>
                )}
              </div>
              <h2 aria-live="polite">{title}</h2>
              {links.open && note ? (
                <StepLinks
                  note={note}
                  plan={plan}
                  follow={followLink}
                  add={addLink}
                  full={steps.length >= mapLimit}
                  think={think}
                  ideas={ideas}
                  links={links}
                />
              ) : (
                <>
                  <button
                    className="map-reason"
                    onClick={reason}
                    aria-keyshortcuts="Y"
                    title="Edit reason (Y)"
                  >
                    <span>
                      <MessageSquareText size={15} />
                      {step.reason ? 'Why here' : 'Why here?'}
                      <PenLine size={13} />
                    </span>
                    {step.reason && <span>{step.reason}</span>}
                  </button>
                  {note ? (
                    <>
                      <div className="step-note-actions">
                        <button className="btn small-btn" onClick={() => openNote(note.id)}>
                          Open main note
                          <ArrowUpRight size={15} />
                        </button>
                        <button
                          className="btn small-btn"
                          title="Create a flashcard (C)"
                          onClick={() => card(noteCard(note))}
                        >
                          <Layers size={15} />
                          Create flashcard
                        </button>
                        <button
                          className="btn small-btn"
                          title="Follow this idea or start a branch (B)"
                          aria-keyshortcuts="B"
                          disabled={steps.length >= mapLimit}
                          onClick={continueStep}
                        >
                          <GitBranch size={15} /> Build on this idea
                        </button>
                        <button
                          className="btn small-btn"
                          aria-keyshortcuts="U"
                          title="Find related main notes (U)"
                          onClick={ideas}
                        >
                          <ScanSearch size={15} /> Find connections
                        </button>
                      </div>
                      {links.supporting.map((material) => (
                        <button
                          className="step-outside"
                          key={material.id}
                          onClick={() => openNote(material.id)}
                        >
                          <Link2 size={15} />
                          <span>
                            <small>Linked {roleNames[roleOf(material)].toLowerCase()}</small>
                            <b className="truncate">{material.title}</b>
                          </span>
                          <ChevronRight size={15} />
                        </button>
                      ))}
                      {note.body && note.body !== note.title && (
                        <Body text={note.body} sources={sourcesOf(note)} onSource={openSource} />
                      )}
                      {sourcesOf(note).map((source, i) => (
                        <Citation key={source.entryId ?? i} source={source} />
                      ))}
                      <OutlineCoach board={board} notes={data.notes} />
                      <div className="row wrap step-tail">
                        <button className="inline-action" onClick={() => go('atlas', note.id)}>
                          <Waypoints size={16} />
                          All connections
                        </button>
                        <button
                          className="inline-action"
                          onClick={() => show({ kind: 'linkNote', id: note.id })}
                        >
                          <CornerDownRight size={15} />
                          Link note
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="muted">
                        This place is reserved for the original note. Restore it from history or remove
                        this step.
                      </p>
                      <button
                        className="inline-action"
                        onClick={() => show({ kind: 'history', id: step.noteId })}
                      >
                        <History size={15} />
                        Note history
                      </button>
                    </>
                  )}
                  <button className="inline-action remove-step" onClick={remove}>
                    <Unlink size={15} />
                    Remove from map
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}

export default function Maps() {
  const { data, id } = useWorkspace()
  const board = id ? getBoard(data, id) : undefined
  if (mapped(board) && board.hidden) return <HiddenBoard board={board} />
  return mapped(board) ? <MapView board={board} /> : <MapIndex missing={!!id} />
}
