import { useMemo, useReducer, useRef } from 'react'
import { ArrowLeft, ArrowLeftRight, ChevronLeft, ChevronRight, Moon, PenLine } from 'lucide-react'
import { useWorkspace } from '../context'
import { assetUrl } from '../edition'
import { flowProgress } from '../flowSession'
import { indexIdeas } from '../links'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { editable } from '../utils'
import { getBoard } from '../studio/boards'
import type { Note } from '../types'
import { mapped, lastStep, lastPair, rememberStep, type MapBoard } from './workspace'
import { HiddenBoard } from './HiddenBoard'
import { Thought } from './Thought'
import './bridge.css'

function PairSession({ board, members }: { board: MapBoard; members: Note[] }) {
  const { active, go, store, data } = useWorkspace()
  const progress = flowProgress(data.flow)
  const [, refresh] = useReducer((n) => n + 1, 0)
  const addedStep = useRef<string | undefined>(undefined)
  const cursor = lastStep(store, board)
  const index = Math.max(
    0,
    members.findIndex((n) => n.id === cursor),
  )
  const first = members[index]
  const pair = lastPair(store, board)
  const second =
    members.find((n) => n.id === pair?.partner && n.id !== first.id) ??
    members[(index + 1) % members.length]
  const draft = pair?.member === first.id && pair.partner === second.id ? pair.draft : undefined
  function change(left: string, right?: string) {
    rememberStep(store, board.id, left, right)
    refresh()
  }
  function next(increment = 1) {
    change(members[(index + increment + members.length) % members.length].id)
  }
  function leave(page: 'maps' | 'studio') {
    // Moving the cursor at save time would switch pairs before the learner
    // can see the result. Select their new claim only as they leave.
    const id = addedStep.current
    if (id && members.some((n) => n.id === id)) rememberStep(store, board.id, id)
    go(page, board.id)
  }
  useStudyKeys(active, (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (editable(e.target)) {
      if (e.key === 'Escape' && e.target instanceof HTMLElement) {
        e.preventDefault()
        e.target.blur()
      }
      return
    }
    if (e.key === 'j' || e.key === 'k') {
      e.preventDefault()
      next(e.key === 'j' ? 1 : -1)
    }
    if (e.key === 'w') {
      e.preventDefault()
      if (!e.repeat) leave('studio')
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      leave('maps')
    }
  })
  function chooser(note: Note, left: boolean) {
    return (
      <label className="idea-choice">
        <span className="eyebrow">{left ? 'First idea' : 'Second idea'}</span>
        <b>{note.title}</b>
        <select
          aria-label={left ? 'First idea' : 'Second idea'}
          value={note.id}
          onChange={(e) => {
            if (left) change(e.currentTarget.value)
            else change(first.id, e.currentTarget.value)
          }}
        >
          {members.map((n, i) => (
            <option key={n.id} disabled={!left && n === first} value={n.id}>
              {i + 1}. {n.title}
            </option>
          ))}
        </select>
        <ChevronRight size={16} aria-hidden />
      </label>
    )
  }
  return (
    <div className="bridge-workspace">
      <div className="bridge-nav between wrap">
        <button className="inline-action" onClick={() => leave('maps')}>
          <ArrowLeft size={15} />
          <span className="truncate">{board.title}</span>
        </button>
        {progress && (
          <button
            className="inline-action resume-solo"
            title={'Resume individual Flow · ' + progress + ' (G F)'}
            onClick={() => go('flow')}
          >
            <Moon size={15} /> Resume individual Flow
          </button>
        )}
        <button
          className="inline-action"
          aria-keyshortcuts="W"
          title="Write in Studio (W)"
          onClick={() => leave('studio')}
        >
          <PenLine size={15} />
          Write <kbd aria-hidden>W</kbd>
        </button>
      </div>
      <div className="bridge-banner">
        <img alt="" src={assetUrl('/night.webp')} />
        <div>
          <span className="eyebrow">
            <Moon size={15} />
            Flow · Connections
          </span>
          <h1>How do these ideas connect?</h1>
          <p>Try an explanation from memory. Then check it against both notes before you keep it.</p>
        </div>
      </div>
      <div className="pair-nav between">
        <span>
          Pair starting at {index + 1} of {members.length}
        </span>
        <span className="row">
          <button
            className="icon-btn"
            aria-label="Previous pair"
            title="Previous pair (K)"
            onClick={() => next(-1)}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            className="icon-btn"
            aria-label="Next pair"
            title="Next pair (J)"
            onClick={() => next()}
          >
            <ChevronRight size={17} />
          </button>
        </span>
      </div>
      <div className="idea-pair">
        {chooser(first, true)}
        <button
          className="icon-btn"
          aria-label="Swap ideas"
          title="Swap ideas"
          onClick={() => change(second.id, first.id)}
        >
          <ArrowLeftRight size={18} />
        </button>
        {chooser(second, false)}
      </div>
      <Thought
        key={JSON.stringify([first.id, second.id, draft?.request])}
        draft={draft}
        a={first}
        b={second}
        board={board}
        addedStep={addedStep}
        next={next}
      />
    </div>
  )
}

export default function Bridge() {
  const { data, id, go } = useWorkspace()
  const board = id ? getBoard(data, id) : undefined
  const members = useMemo(() => {
    const { byId } = indexIdeas(data.notes)
    return board?.structure?.steps.flatMap((s) => byId.get(s.noteId) ?? []) ?? []
  }, [board?.structure, data.notes])
  if (mapped(board) && board.hidden) return <HiddenBoard board={board} />
  if (!mapped(board) || members.length < 2)
    return (
      <div className="empty-state">
        <Moon size={24} />
        <h2>Start with two notes</h2>
        <p>Choose two ideas on the same map to try an explanation.</p>
        <div className="row wrap">
          <button className="btn" onClick={() => go('flow')}>
            Individual Flow
          </button>
          <button className="btn primary" onClick={() => go('maps', mapped(board) ? board.id : '')}>
            {mapped(board) ? 'Back to map' : 'All maps'}
          </button>
        </div>
      </div>
    )
  return <PairSession board={board} members={members} />
}
