import { indexIdeas } from '../links'
import { isMain } from '../zettel/branches'
import { useMemo } from 'react'
import { ArrowUpRight, Layers, Map as MapIcon, Plus, Route, Waypoints, PenLine } from 'lucide-react'
import { useWorkspace, byDate } from '../context'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { editable } from '../utils'
import type { Note } from '../types'
import { isMember, mapLimit } from './model'
import { enterMap, mapped } from './workspace'
import { useStudy } from './useStudy'
import './noteMaps.css'

// A synthesis is the result of writing from a board. It is not itself
// part of the outline unless the writer separately gives it a place.
export function SynthesisOrigin({ noteId }: { noteId: string }) {
  const { data, go } = useWorkspace()
  const boards = useMemo(
    () => (data.boards ?? []).filter((b) => !b.hidden && b.resultId === noteId).sort(byDate),
    [data.boards, noteId],
  )
  if (!boards.length) return null
  return (
    <div className="synthesis-origin">
      {boards.map((b) => (
        <div role="group" aria-label="Written in Studio" className="row wrap" key={b.id}>
          <button className="inline-action" onClick={() => go('studio', b.id)} title={b.title}>
            <PenLine size={14} /> Return to Studio
          </button>
          {mapped(b) && (
            <button className="inline-action" onClick={() => go('maps', b.id)} title={b.title}>
              <MapIcon size={14} /> Open source map
            </button>
          )}
          {boards.length > 1 && <span className="truncate">{b.title}</span>}
        </div>
      ))}
    </div>
  )
}

export function NoteMaps({ noteId }: { noteId: string }) {
  const w = useWorkspace()
  const maps = useMemo(
    () =>
      (w.data.boards ?? [])
        .filter(mapped)
        .filter((b) => !b.hidden && isMember(b, noteId))
        .sort(byDate),
    [w.data.boards, noteId],
  )
  if (!indexIdeas(w.data.notes).byId.has(noteId)) return null
  return (
    <div className="note-maps row wrap">
      <button
        className="inline-action"
        title="Add to a Topic hub or structure note (T)"
        aria-keyshortcuts="T"
        onClick={() => w.show({ kind: 'placeOnMap', noteIds: [noteId] })}
      >
        <MapIcon size={16} />
        Add to map <kbd aria-hidden>T</kbd>
      </button>
      {maps.map((b) => {
        const Icon = b.structure.kind === 'train' ? Route : Waypoints
        return (
          <button
            title={b.title}
            className="membership"
            key={b.id}
            onClick={() => enterMap(w, b.id, noteId)}
          >
            <Icon size={15} />
            <span className="truncate">{b.title}</span>
            <ArrowUpRight size={13} />
          </button>
        )
      })}
    </div>
  )
}

export function TopicStudy({ topic, notes }: { topic: string; notes: Note[] }) {
  const { active, show } = useWorkspace()
  const ids = useMemo(() => notes.filter(isMain).map((n) => n.id), [notes])
  const all = useMemo(() => notes.map((n) => n.id), [notes])
  const { study, due, available } = useStudy(all)
  useStudyKeys(active, (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || editable(e.target)) return
    if (e.key.toLowerCase() === 'r') {
      e.preventDefault()
      if (!e.repeat) study(e.shiftKey)
    }
  })
  return (
    <div className="topic-study">
      <div className="row">
        <button
          className="btn small-btn"
          disabled={!due}
          title="Review this topic (R)"
          onClick={() => study()}
        >
          <Layers size={14} />
          Review {due}
        </button>
        <button
          className="btn small-btn"
          disabled={!available}
          title="Practice without scheduling (Shift + R)"
          onClick={() => study(true)}
        >
          Practice {available}
        </button>
      </div>
      <button
        className="inline-action"
        disabled={ids.length === 0 || ids.length > mapLimit}
        title={
          ids.length > mapLimit
            ? 'Filter to ' + mapLimit + ' notes or fewer'
            : 'Create a Topic hub from the current results'
        }
        onClick={() => show({ kind: 'mapDetails', noteIds: ids, title: topic })}
      >
        <Plus size={15} />
        Create Topic hub · {ids.length}
      </button>
    </div>
  )
}
