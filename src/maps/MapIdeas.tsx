import { useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Link2, MapPin, Moon, Plus, Search } from 'lucide-react'
import { limits } from '../assistant/local'
import { useMeaning } from '../assistant/useMeaning'
import { LinkAdvisor, useCodexRanking } from '../assistant/ModelAid'
import { useWorkspace } from '../context'
import { useFiltered, useSuggestions } from '../discovery/useSuggestions'
import { useTopicHub } from '../discovery/useTopicHub'
import { clue, excerpt } from '../discovery/rank'
import { PageButtons } from '../Paged'
import { putBoard } from '../studio/boards'
import type { Note } from '../types'
import { isCapture } from '../zettel/roles'
import { appendSteps, mapLimit } from './model'
import { enterMap, rememberStep, type MapBoard } from './workspace'
import './mapIdeas.css'

const scopes = ['Related', 'By meaning', 'On this map', 'Elsewhere'] as const
const size = limits.candidates

export function MapIdeas({
  board,
  note,
  onLinked,
}: {
  board: MapBoard
  note: Note
  onLinked: (id: string) => void
}) {
  const w = useWorkspace()
  const [scope, setScope] = useState<(typeof scopes)[number]>('Related')
  const [text, search] = useState('')
  const [index, setIndex] = useState(0)
  const rows = useRef<HTMLDivElement>(null)
  const all = useSuggestions(note, w.data.notes, 'all')
  const { found, filterHub } = useTopicHub(all, () => setIndex(0))
  const members = useMemo(() => new Set(board.structure.steps.map((s) => s.noteId)), [board.structure])
  const semantic = scope === 'By meaning'
  const choices = useMemo(() => {
    return found?.filter((h) => {
      const inside = members.has(h.n.id)
      if (isCapture(h.n)) return false
      if (scope === 'By meaning') return true
      if (scope === 'Related') return h.score > 0 || inside
      return scope === 'On this map' ? inside : !inside
    })
  }, [scope, found, members])
  const { matches, unavailable } = useMeaning(note, choices, semantic)
  const { list: local, busy } = useFiltered(matches, 'all', text)
  const { list, ranking } = useCodexRanking(
    note,
    local,
    semantic && !busy,
    () => setIndex(0),
    text ? undefined : choices,
  )
  const cursor = Math.min(list.length - 1, index)
  const hit = list[cursor]
  const inside = hit && members.has(hit.n.id)
  const page = Math.max(0, Math.floor(cursor / size))
  const shown = list.slice(page * size, (page + 1) * size)
  const passage = hit && excerpt(hit.n, hit.shared, text, 164)
  function choose(next: number) {
    if (!list[next]) return
    setIndex(next)
    requestAnimationFrame(() =>
      rows.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }),
    )
  }
  function review(candidate: Note, reason = '') {
    w.show({
      kind: 'describe',
      from: note.id,
      to: candidate.id,
      proposed: reason,
      onCreated: () => onLinked(candidate.id),
    })
  }
  function bring() {
    if (!hit || members.size >= mapLimit || inside) return
    w.write((d) => putBoard(d, appendSteps(board, [hit.n.id])))
    enterMap(w, board.id, hit.n.id)
  }
  function pair() {
    if (!inside) return
    rememberStep(w.store, board.id, note.id, hit.n.id)
    w.go('bridge', board.id)
  }
  return (
    <section
      className="map-form stack map-ideas"
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing || !hit) return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          choose(cursor + (e.key === 'ArrowDown' ? 1 : -1))
        }
      }}
    >
      <h2>Find connections</h2>
      <p>
        Compare <strong>{note.title}</strong> with unlinked main notes.{' '}
        {semantic
          ? 'An offline English model ranks similar language. Check the context before linking.'
          : 'Look for a common term, topic or mutual connection.'}
      </p>
      <div className="row wrap map-idea-scopes" role="group" aria-label="Where to look">
        {scopes.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={scope === s}
            onClick={() => {
              setIndex(0)
              setScope(s)
            }}
          >
            {s}
          </button>
        ))}
      </div>
      {filterHub}
      <label className="row field-search">
        <Search size={16} />
        <input
          aria-label="Filter possible links"
          placeholder="Filter main notes…"
          data-initial-focus
          value={text}
          onChange={(e) => {
            setIndex(0)
            search(e.currentTarget.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && hit && !e.nativeEvent.isComposing) {
              e.preventDefault()
              review(hit.n)
            }
          }}
        />
      </label>
      <div className="between">
        <small className="muted" role="status">
          {busy
            ? 'Comparing main notes…'
            : list.length + ' ' + (list.length === 1 ? 'possibility' : 'possibilities')}
        </small>
        <PageButtons
          label="possible links"
          page={page}
          total={Math.ceil(list.length / size)}
          jump={(p) => choose(p * size)}
        />
      </div>
      {ranking}
      {hit ? (
        <>
          <div role="group" aria-label="Possible links" ref={rows} className="map-possibilities">
            {shown.map((option, i) => (
              <button
                key={option.n.id}
                aria-pressed={hit === option}
                onClick={() => choose(page * size + i)}
              >
                <span className="truncate">{option.n.title}</span>
                <small className="truncate">{clue(option)}</small>
                {members.has(option.n.id) && <MapPin size={14} aria-label="On this map" />}
              </button>
            ))}
          </div>
          <article className="map-hint">
            <span className="muted">
              {inside ? 'On this map' : 'Outside this map'} · {passage.kind}
            </span>
            <button
              type="button"
              className="inline-action"
              title="Open main note"
              onClick={() => w.openNote(hit.n.id)}
            >
              {hit.n.title}
              <ArrowUpRight size={14} />
            </button>
            {(passage.before || passage.match || passage.after) && (
              <p>
                {passage.before}
                {passage.match && <mark>{passage.match}</mark>}
                {passage.after}
              </p>
            )}
          </article>
          <div className="row wrap map-idea-actions">
            <button className="btn primary" type="button" onClick={() => review(hit.n)}>
              <Link2 size={16} />
              Describe and link
            </button>
            {inside ? (
              <button className="btn" type="button" onClick={pair}>
                <Moon size={15} />
                Think together
              </button>
            ) : (
              <button
                className="btn"
                type="button"
                disabled={members.size >= mapLimit}
                onClick={bring}
                title="Include this note without creating a link"
              >
                <Plus size={15} />
                {members.size >= mapLimit ? 'Map full' : 'Add to map'}
              </button>
            )}
          </div>
          <LinkAdvisor from={note} candidates={shown.map((item) => item.n)} onReview={review} />
        </>
      ) : (
        !busy && (
          <p className="muted">
            {text
              ? 'No matches here. Try another word.'
              : unavailable
                ? 'The local model could not open. Choose Related to compare words and shared connections.'
                : semantic
                  ? 'No close matches. Try Related or Elsewhere.'
                  : scope === 'Related'
                    ? 'No unlinked main notes share a clue yet. Choose Elsewhere to look farther.'
                    : 'No unlinked main notes in this group.'}
          </p>
        )
      )}
      <button className="inline-action" onClick={() => w.go('discover', note.id)}>
        Explore the whole library <ArrowUpRight size={14} />
      </button>
    </section>
  )
}
