import { useMemo, useState } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Moon,
  PenLine,
  ScanSearch,
  Waypoints,
} from 'lucide-react'
import { useWorkspace } from '../context'
import { NoteSelect } from '../NoteSelect'
import { roleOf, roleNames } from '../zettel/roles'
import { indexNotes, indexIdeas } from '../links'
import { sourcesOf } from '../zettel/references'
import type { Note, MapStep } from '../types'
import type { Diagram } from './layout'
import './stepLinks.css'

// A map connects neighboring positions. Its idea links also include original
// branches and written links. Keep supporting material out of both sets.
export function useStepLinks(steps: MapStep[], note?: Note) {
  const { data } = useWorkspace()
  const { adjacent, byId } = indexIdeas(data.notes)
  const [shown, show] = useState(false)
  const [pair, choose] = useState<{ from: string; to: string }>()
  const { items, indices, matches, supporting } = useMemo(() => {
    const ids = note && adjacent.get(note.id)
    const items: Note[] = []
    const indices = new Map<string, number>()
    if (ids?.size) {
      steps.forEach(({ noteId }, index) => {
        const next = ids.has(noteId) && byId.get(noteId)
        if (next) {
          items.push(next)
          indices.set(noteId, index)
        }
      })
    }
    const all = indexNotes(data.notes)
    const cited = new Set(note && sourcesOf(note).map((s) => s.entryId))
    const supporting = note
      ? Array.from(all.adjacent.get(note.id) ?? []).flatMap((id) => {
          const n = all.byId.get(id)
          return n && !byId.has(id) && !cited.has(id) ? [n] : []
        })
      : []
    for (const id of ids ?? []) {
      if (indices.has(id)) continue
      const neighbor = byId.get(id)
      if (!neighbor) continue
      items.push(neighbor)
    }
    return { items, indices, matches: Array.from(indices.values()), supporting }
  }, [note, steps, adjacent, byId])
  const position = Math.max(
    0,
    pair && pair.from === note?.id ? items.findIndex((n) => n.id === pair.to) : 0,
  )
  const open = !!note && shown
  const other = open && items[position]
  const target = other ? { note: other, index: indices.get(other.id) } : undefined
  const outside = !!target && target.index === undefined
  function select(id: string) {
    if (note) {
      choose({ from: note.id, to: id })
      show(true)
    }
  }
  function turn(step: number) {
    if (items.length > 1) select(items[(position + step + items.length) % items.length].id)
  }
  return {
    items,
    indices,
    matches,
    position,
    target,
    outside,
    within: indices.size,
    supporting,
    select,
    turn,
    open,
    toggle: () => show(!open),
  }
}

export type StepLinksState = ReturnType<typeof useStepLinks>

function Direction({ from, to, incoming = false }: { from: Note; to: Note; incoming?: boolean }) {
  const { data, show } = useWorkspace()
  const { labels, outgoing } = indexNotes(data.notes)
  if (!outgoing.get(from.id)?.includes(to))
    return from.predecessor === to.id ? (
      <p>
        {from.title} <b>continues from</b> {to.title}
      </p>
    ) : null
  const info = labels.get(from.id + '/' + to.id)
  return (
    <button
      className="step-direction"
      title={
        info
          ? 'Edit this relationship or make a flashcard'
          : 'Explain this relationship or make a flashcard'
      }
      onClick={() => show({ kind: 'describe', from: from.id, to: to.id, directed: true })}
    >
      <span>
        {incoming ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
        {incoming ? 'Backlink' : 'Outgoing link'}
        <PenLine size={14} />
      </span>
      <span>
        {from.title} <b>{info?.label ?? 'links to'}</b> {to.title}
      </span>
      {info?.reason && <span>{info.reason}</span>}
    </button>
  )
}
export function StepLinks({
  note,
  links,
  plan,
  follow,
  add,
  full,
  think,
  ideas,
}: {
  note: Note
  links: StepLinksState
  plan: Diagram
  follow: () => void
  add: () => void
  full: boolean
  think: () => void
  ideas: () => void
}) {
  const { go, data } = useWorkspace()
  const { items, within, position, target, outside, select, turn } = links
  const { labels } = indexNotes(data.notes)
  const reverseFirst =
    target && labels.has(target.note.id + '/' + note.id) && !labels.has(note.id + '/' + target.note.id)

  return (
    <section className="step-links" aria-label="Note relationships" tabIndex={-1}>
      {target ? (
        <>
          {within > 0 && items.length > within && (
            <div className="link-scope" role="group" aria-label="Linked notes">
              <button aria-pressed={!outside} onClick={() => select(items[0].id)}>
                On map · {within}
              </button>
              <button aria-pressed={outside} onClick={() => select(items[within].id)}>
                Outside · {items.length - within}
              </button>
            </div>
          )}
          <div className="between">
            <span>
              {target.index === undefined
                ? 'Outside map'
                : 'Step ' + plan.vertices[target.index].address}{' '}
              · {roleNames[roleOf(target.note)]}
            </span>
            {items.length > 1 && (
              <div className="row">
                <button
                  className="icon-btn"
                  aria-label="Previous link"
                  title="Previous link (←)"
                  onClick={() => turn(-1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <span>
                  {position + 1}/{items.length}
                </span>
                <button
                  className="icon-btn"
                  aria-label="Next link"
                  title="Next link (→)"
                  onClick={() => turn(1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
          {items.length === 1 ? (
            <strong className="link-only">{target.note.title}</strong>
          ) : (
            <NoteSelect
              label="Linked main note to explore"
              items={items}
              value={target.note}
              choose={select}
            />
          )}
          <div className="step-note-actions">
            <button className="btn small-btn" title="Follow link (Enter)" onClick={follow}>
              {outside ? (
                <>
                  <ArrowUpRight size={14} /> Open main note
                </>
              ) : (
                <>
                  <GitBranch size={14} />
                  Go to step
                </>
              )}
            </button>
            {outside ? (
              <button
                className="btn small-btn"
                onClick={add}
                disabled={full}
                aria-keyshortcuts="Shift+Enter"
                title="Add the linked note to this map (Shift + Enter)"
              >
                {full ? 'Map full' : 'Add to map'}
              </button>
            ) : (
              <button className="btn small-btn" title="Explain this pair (F)" onClick={think}>
                <Moon size={14} />
                Think together
              </button>
            )}
          </div>
          <div className="step-directions" aria-live="polite">
            {(reverseFirst ? [true, false] : [false, true]).map((incoming) =>
              incoming ? (
                <Direction key="in" from={target.note} to={note} incoming />
              ) : (
                <Direction key="out" from={note} to={target.note} />
              ),
            )}
          </div>
          {indexNotes(data.notes).adjacent.get(note.id)?.has(target.note.id) && (
            <p>Choose a direction to edit its description or make a flashcard.</p>
          )}
        </>
      ) : (
        <p>No main notes link to or from this idea yet. Find another idea to connect.</p>
      )}
      <div className="row wrap step-tail">
        <button className="inline-action" onClick={ideas}>
          <ScanSearch size={15} />
          Find connections
        </button>
        <button className="inline-action" onClick={() => go('atlas', note.id)}>
          <Waypoints size={15} />
          All connections
        </button>
      </div>
    </section>
  )
}
