import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Feather,
  Layers,
  Map as MapIcon,
  Plus,
  Route,
  Search,
  Waypoints,
  X,
} from 'lucide-react'
import { assetUrl } from '../edition'
import { useVisibility } from '../assistant/visibility'
import { useWorkspace, byDate, tagsOf, relative, color } from '../context'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { useWorkspaceSearch } from '../navigation/useWorkspaceSearch'
import type { BoardHit, SearchAction } from '../navigation/workspaceSearch'
import { indexIdeas, normalize } from '../links'
import { openExample } from './home'
import { editable } from '../utils'
import { canIllustrate, exampleTitle } from './example'
import { mapLimit } from './model'
import { enterMap, mapLabel, mapped, type MapBoard } from './workspace'
import { mapHint } from './search'
import { arrange, curve } from './layout'
import './mapIndex.css'

const noActions: SearchAction[] = []

function Sketch({ board }: { board: MapBoard }) {
  const { data } = useWorkspace()
  const byId = indexIdeas(data.notes).byId
  const { center, vertices, edges, width, height } = useMemo(
    () => arrange({ ...board.structure, steps: board.structure.steps.slice(0, 16) }),
    [board.structure],
  )
  const point = (at: number) => (at < 0 ? center! : vertices[at])
  return (
    <svg className="atlas-sketch" viewBox={'0 0 ' + width + ' ' + height} aria-hidden>
      {edges.map(({ from, to }) => (
        <path
          key={to}
          d={curve(point(from), point(to))}
          fill="none"
          stroke="currentColor"
          strokeWidth="7"
          opacity=".52"
        />
      ))}
      {vertices.map((v) => {
        const note = byId.get(board.structure.steps[v.index].noteId)
        return (
          <circle
            key={v.index}
            cx={v.x}
            cy={v.y}
            r={32}
            fill={note ? color(note.tags[0]) : 'none'}
            stroke="currentColor"
            strokeWidth={note ? 0 : 4}
          />
        )
      })}
      {center && <circle cx={center.x} cy={center.y} r="42" fill="currentColor" />}
    </svg>
  )
}

function Card({
  hit,
  visit,
  allowed,
}: {
  hit: BoardHit
  visit: (hit: BoardHit) => void
  allowed: ReturnType<typeof useVisibility>
}) {
  const { data } = useWorkspace()
  const { item: board, match } = hit
  // A blind Studio attempt has only a public title. Don't draw its members
  // or show the guiding premise until the learner reveals their sources.
  if (board.hidden || !mapped(board)) {
    return (
      <button className="map-summary" onClick={() => visit(hit)}>
        <span className="eyebrow">
          <Feather size={16} /> Sources hidden
        </span>
        <span className="map-card-line">
          <strong>{board.title}</strong>
        </span>
        <span className="map-card-count">
          Resume in Studio <ArrowUpRight size={17} />
        </span>
      </button>
    )
  }
  const { byId } = indexIdeas(data.notes)
  const { steps, kind, premise } = board.structure
  const missing = steps.filter((s) => !byId.has(s.noteId)).length
  const Icon = kind === 'hub' ? Waypoints : Route
  return (
    <button className="map-summary" data-kind={kind} onClick={() => visit(hit)}>
      <span className="eyebrow">
        <Icon size={16} />
        {mapLabel(kind)}
      </span>
      <span className="map-card-line">
        <strong>{board.title}</strong>
        {!!steps.length && <Sketch board={board} />}
      </span>
      <span className="map-card-intro" data-match={!!match || undefined}>
        {match
          ? mapHint(match)
          : (allowed.text(premise) && premise) ||
            steps
              .slice(0, 3)
              .map((s) => {
                const note = byId.get(s.noteId)
                return note && allowed.note(note) ? note.title : undefined
              })
              .filter(Boolean)
              .join(' · ') ||
            'Open this map to choose its entry points.'}
      </span>
      <span className="map-card-count">
        <span>
          {steps.length} {steps.length === 1 ? 'main note' : 'main notes'}
          {missing ? ' · ' + missing + ' missing' : ''} · {relative(board.updated)}
        </span>
        <ArrowUpRight size={17} />
      </span>
    </button>
  )
}

export default function MapIndex({ missing = false }: { missing?: boolean }) {
  const allowed = useVisibility()
  const w = useWorkspace()
  const { data, active, go, show } = w
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(18)
  const [topicLimit, more] = useState(12)
  const input = useRef<HTMLInputElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  const maps = useMemo(() => (data.boards ?? []).filter(mapped).sort(byDate), [data.boards])
  const topics = useMemo(() => tagsOf([...indexIdeas(data.notes).byId.values()]), [data.notes])
  // One extra note flags an oversized topic without keeping the full list.
  // Defer sorting until the user asks to start a particular hub.
  const members = useMemo(() => {
    const groups = new Map<string, typeof data.notes>()
    for (const n of data.notes) {
      if (n.role && n.role !== 'main') continue
      for (const topic of n.tags) {
        const notes = groups.get(topic)
        if (!notes) groups.set(topic, [n])
        else if (notes.length <= mapLimit && notes.at(-1) !== n) notes.push(n)
      }
    }
    return groups
  }, [data.notes])
  const canTry = useMemo(() => canIllustrate(data), [data.notes, data.boards, data.books])
  const term = normalize(query)
  const { rows, request, loading } = useWorkspaceSearch(
    { ...data, boards: maps },
    noActions,
    'map',
    query,
    false,
  )
  const entries = rows.filter((hit) => hit.kind === 'board')
  const matches = topics.filter(([name]) => normalize(name).includes(term))
  function visit(hit?: BoardHit) {
    if (hit?.item.hidden) go('studio', hit.item.id)
    else if (hit) enterMap(w, hit.item.id, hit.match?.memberId)
    else if (matches[0]) go('notes', 'tag:' + matches[0][0])
  }
  // An immediate Enter belongs to this query only. Do not open a topic
  // while a large map search is still resolving its first matching step.
  const pending = useRef<typeof request>(undefined)
  useLayoutEffect(() => {
    if (!pending.current || loading) return
    const waiting = pending.current
    pending.current = undefined
    if (active && waiting === request && document.activeElement === input.current) visit(entries[0])
  })
  function newMap() {
    show({ kind: 'mapDetails', title: query.trim() })
  }
  useStudyKeys(active, (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || editable(e.target)) return
    if (e.key === '/') {
      e.preventDefault()
      input.current?.focus()
    }
    if (e.key === 'b') {
      e.preventDefault()
      if (!e.repeat) newMap()
    }
    if (e.key === 'j' || e.key === 'k') {
      const buttons = Array.from(grid.current?.querySelectorAll<HTMLButtonElement>('.map-summary') ?? [])
      if (!buttons.length) return
      e.preventDefault()
      const prev = buttons.findIndex((b) => b === document.activeElement)
      buttons[
        prev < 0
          ? e.key === 'j'
            ? 0
            : buttons.length - 1
          : (prev + (e.key === 'j' ? 1 : -1) + buttons.length) % buttons.length
      ]?.focus()
    }
  })
  return (
    <div className="map-index">
      <div className="map-intro between wrap">
        <div>
          <span className="eyebrow">
            <MapIcon size={15} />
            Connections
          </span>
          <h1>Maps</h1>
        </div>
        <div className="row wrap">
          <button className="btn" onClick={() => go('atlas')}>
            <Waypoints size={16} />
            All connections
          </button>
          <button className="btn primary" onClick={newMap} aria-keyshortcuts="B">
            <Plus size={17} />
            New map
          </button>
        </div>
      </div>
      {missing && (
        <p role="status">That map is no longer available. Choose another or start a new one.</p>
      )}
      {(!maps.length || (canTry && !term && maps.length < 3)) && (
        <section className="map-invitation">
          <img src={assetUrl('/atlas.webp')} alt="" />
          <div>
            <span className="eyebrow">{canTry ? 'A sample structure note' : 'Your own index'}</span>
            <h2>{canTry ? exampleTitle : 'Give an idea somewhere to go.'}</h2>
            <p>
              {canTry
                ? 'Follow six main notes from the illusion of knowing to a better way to check your memory.'
                : 'Group main notes in a Topic hub or arrange them into an argument in a structure note. The same ideas can appear in both.'}
            </p>
            <button className="btn" onClick={canTry ? () => openExample(w) : newMap}>
              {canTry ? 'Add sample structure note' : 'Start a map'} <ArrowRight size={16} />
            </button>
          </div>
        </section>
      )}
      <label className="row field-search">
        <Search size={17} />
        <input
          ref={input}
          aria-label="Search maps and tags"
          value={query}
          placeholder="Find a map or tag"
          onBlur={() => {
            pending.current = undefined
          }}
          onChange={(e) => {
            pending.current = undefined
            setQuery(e.currentTarget.value)
            setLimit(18)
            more(12)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.repeat) return
            if (e.key === 'Escape') {
              e.preventDefault()
              setQuery('')
              e.currentTarget.blur()
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              if (loading) pending.current = request
              else visit(entries[0])
            }
          }}
        />
        {query ? (
          <button aria-label="Clear map search" onClick={() => setQuery('')}>
            <X size={16} />
          </button>
        ) : (
          <kbd>/</kbd>
        )}
      </label>
      {loading && (
        <p className="muted" role="status">
          Searching maps…
        </p>
      )}
      {entries.length > 0 && (
        <section>
          <div className="between">
            <h2>
              My maps <small>{entries.length}</small>
            </h2>
          </div>
          <div className="map-cards" ref={grid}>
            {entries.slice(0, limit).map((hit) => (
              <Card key={hit.item.id} hit={hit} visit={visit} allowed={allowed} />
            ))}
          </div>
          {entries.length > limit && (
            <button className="btn more-maps" onClick={() => setLimit(limit + 18)}>
              Show more maps
            </button>
          )}
        </section>
      )}
      {term && !loading && !entries.length && !matches.length && (
        <div className="stack empty-index">
          <p>No maps or tags found.</p>
          <button className="btn" onClick={newMap}>
            <Plus size={16} />
            Create map from search
          </button>
        </div>
      )}
      {matches.length > 0 && (
        <section>
          <div className="between">
            <h2>
              Tags <small>{matches.length}</small>
            </h2>
          </div>
          <p className="muted">
            Choose tagged main notes to start a Topic hub. Changing tags later leaves your hub intact.
          </p>
          <div className="atlas-topics">
            {matches.slice(0, topicLimit).map(([topic, count]) => {
              const notes = members.get(topic) ?? []
              const fits = notes.length > 0 && notes.length <= mapLimit
              return (
                <div key={topic} className="row">
                  <button className="topic-link" onClick={() => go('notes', 'tag:' + topic)}>
                    <i className="dot" style={{ background: color(topic) }} />
                    <span className="truncate">{topic}</span>
                    <small>{count}</small>
                    <ChevronRight size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label={'Create Topic hub for ' + topic}
                    title={
                      'New Topic hub · ' +
                      (fits
                        ? notes.length + (notes.length === 1 ? ' main note' : ' main notes')
                        : 'choose notes')
                    }
                    onClick={() =>
                      show({
                        kind: 'mapDetails',
                        title: topic,
                        noteIds: fits ? [...notes].sort(byDate).map((n) => n.id) : [],
                      })
                    }
                  >
                    <Plus size={17} />
                  </button>
                </div>
              )
            })}
          </div>
          {matches.length > topicLimit && (
            <button className="btn more-maps" onClick={() => more(topicLimit + 12)}>
              Show more tags
            </button>
          )}
        </section>
      )}
      {!term && (
        <section className="map-foot row wrap">
          <button className="inline-action" onClick={() => go('notes', 'inbox:')}>
            <BookOpen size={16} />
            Develop a capture
          </button>
          <button className="inline-action" onClick={() => show({ kind: 'boards' })}>
            <Layers size={16} />
            Studio boards
          </button>
        </section>
      )}
    </div>
  )
}
