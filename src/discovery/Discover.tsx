import { useMeaning } from '../assistant/useMeaning'
import { useVisibility } from '../assistant/visibility'
import { LinkAdvisor, useCodexRanking } from '../assistant/ModelAid'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Lightbulb, Search, Waypoints, Tags, Undo2, X } from 'lucide-react'
import { color, useWorkspace } from '../context'
import { NoteSelect } from '../NoteSelect'
import { PageButtons } from '../Paged'
import { editable } from '../utils'
import { indexIdeas } from '../links'
import { setNoteLink } from '../versions'
import type { Note } from '../types'
import { useFiltered, useSuggestions } from './useSuggestions'
import { useTopicHub } from './useTopicHub'
import { clue, type Filter } from './rank'
import { Pair } from './Pair'
import './discover.css'

const pageSize = 6
type Choice = Filter | 'meaning'
const filters: { key: Choice; name: string }[] = [
  { key: 'suggestions', name: 'Suggested pairs' },
  { key: 'meaning', name: 'By meaning · English' },
  { key: 'mentions', name: 'Unlinked mentions' },
  { key: 'across', name: 'Across topics' },
  { key: 'path', name: 'Shared connections' },
  { key: 'all', name: 'All unconnected main notes' },
]
function Explore({ start }: { start: Note }) {
  const { data, active, openNote, show, go, write, back } = useWorkspace()
  const allowed = useVisibility()
  const network = indexIdeas(data.notes)
  const notes = useMemo(() => [...network.byId.values()], [network.byId])
  const all = useSuggestions(start, data.notes, 'all')
  const [filter, setFilter] = useState<Choice>('suggestions')
  const { found, filterHub } = useTopicHub(all, () => changeFilter(filter))
  const [query, setQuery] = useState('')
  const [chosen, choose] = useState('')
  const [swapped, swap] = useState('')
  const [last, remember] = useState<{ from: string; to: string }>()
  const [position, setPosition] = useState(0)
  const search = useRef<HTMLInputElement>(null)
  const details = useRef<HTMLDivElement>(null)
  const confirmation = useRef<HTMLDivElement>(null)
  const added =
    last && network.byId.get(last.from)?.links.includes(last.to) && network.byId.has(last.to)
      ? last
      : undefined
  useEffect(() => {
    if (added) confirmation.current?.scrollIntoView({ block: 'nearest' })
  }, [added])
  const label = added ? network.labels.get(added.from + '/' + added.to) : undefined
  const { matches, unavailable } = useMeaning(start, found, filter === 'meaning')
  const { list: local, busy } = useFiltered(matches, filter === 'meaning' ? 'all' : filter, query)
  const { list, ranking } = useCodexRanking(
    start,
    local,
    filter === 'meaning' && !busy,
    () => changeFilter('meaning'),
    query ? undefined : found,
  )
  const index = useMemo(() => {
    const selected = chosen ? list.findIndex((x) => x.n.id === chosen) : -1
    return selected >= 0 ? selected : Math.max(0, Math.min(list.length - 1, position))
  }, [chosen, position, list])
  const hit = list[index]
  const page = Math.floor(index / pageSize)
  const direction = hit && (hit.mention === 'to') !== (swapped === hit.n.id)
  const from = direction ? hit?.n : start
  const to = direction ? start : hit?.n
  function select(next: number, scroll = false) {
    if (!list[next]) return
    choose(list[next].n.id)
    setPosition(next)
    swap('')
    if (scroll && details.current) {
      const panel = details.current
      if (panel.clientWidth === panel.parentElement?.clientWidth)
        panel.scrollIntoView({ block: 'start' })
    }
  }
  const move = (delta: number) => select(index + delta, true)
  function changeFilter(next: Choice) {
    setFilter(next)
    choose('')
    setPosition(0)
    swap('')
  }
  function reverse() {
    if (hit) swap(swapped === hit.n.id ? '' : hit.n.id)
  }
  function link() {
    if (!from || !to || busy) return
    const a = from.id,
      b = to.id
    write((d) => {
      const { byId, adjacent } = indexIdeas(d.notes)
      return !byId.has(a) || !byId.has(b) || adjacent.get(a)?.has(b) ? d : setNoteLink(d, a, b)
    })
    remember({ from: a, to: b })
    setPosition(index)
    choose('')
    swap('')
  }
  function undo() {
    if (!added || label) return
    write((d) =>
      indexIdeas(d.notes).labels.has(added.from + '/' + added.to)
        ? d
        : setNoteLink(d, added.from, added.to, false),
    )
    choose(start.id === added.from ? added.to : added.from)
    remember(undefined)
  }
  const explain = () => hit && show({ kind: 'connection', left: start.id, right: hit.n.id })
  const describe = () => added && show({ kind: 'describe', ...added, directed: true })
  useStudyKeys(active, (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || editable(e.target)) return
    if (e.key === 'j' || e.key === 'k') {
      e.preventDefault()
      move(e.key === 'j' ? 1 : -1)
      return
    }
    if (e.repeat) return
    switch (e.key) {
      case '/':
        search.current?.focus()
        break
      case 'd':
        reverse()
        break
      case 'l':
        link()
        break
      case 'x':
        explain()
        break
      case 'z':
        undo()
        break
      case 'y':
        describe()
        break
      case 'Enter':
        if (!hit || (e.target instanceof Element && e.target.closest('button, a, summary'))) return
        openNote(hit.n.id)
        break
      case 'Escape':
        back('atlas')
        break
      default:
        return
    }
    e.preventDefault()
  })
  return (
    <div className="page discovery stack">
      <header className="find-intro">
        <button className="inline-action" onClick={() => go('atlas', start.id)}>
          <ArrowLeft size={15} /> Connections
        </button>
        <h1>Find connections</h1>
        <p>Look for a mention, a shared idea or a mutual link.</p>
      </header>
      <div className="find-source">
        <span className="eyebrow">
          <Waypoints size={16} />
          Starting main note
        </span>
        <NoteSelect
          items={notes}
          value={start}
          label="Starting main note"
          choose={(id) => go('discover', id)}
        />
        <button className="inline-action" onClick={() => openNote(start.id)}>
          Open main note
        </button>
      </div>
      {added && (
        <div className="find-recent between wrap" ref={confirmation}>
          <span role="status">
            <Check size={16} /> Linked {network.byId.get(added.from)!.title} →{' '}
            {network.byId.get(added.to)!.title}
          </span>
          <div className="row wrap">
            <button className="inline-action" onClick={describe}>
              <Tags size={15} /> {label ? 'Edit description' : 'Describe link'}
              <kbd>Y</kbd>
            </button>
            {!label && (
              <button className="inline-action" onClick={undo}>
                <Undo2 size={15} /> Undo <kbd>Z</kbd>
              </button>
            )}
            <button
              aria-label="Dismiss link details"
              className="icon-btn"
              onClick={() => remember(undefined)}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}
      <div className="find-layout">
        <aside className="find-list stack" aria-label="Other main notes">
          {filterHub}
          <select
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.currentTarget.blur()
              }
            }}
            aria-label="Filter connections"
            value={filter}
            onChange={(e) => changeFilter(e.target.value as Choice)}
          >
            {filters.map((f) => (
              <option key={f.key} value={f.key}>
                {f.name}
              </option>
            ))}
          </select>
          <div className="find-search">
            <Search size={16} />
            <input
              ref={search}
              placeholder="Find in this list…"
              aria-label="Find in this list"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                choose('')
                setPosition(0)
                swap('')
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Escape') {
                  e.preventDefault()
                  if (query) setQuery('')
                  else e.currentTarget.blur()
                }
                if (e.key === 'Enter') {
                  e.preventDefault()
                  e.currentTarget.blur()
                  select(0, true)
                }
              }}
            />
            <kbd aria-hidden="true">/</kbd>
          </div>
          <div className="between">
            <span className="muted" role="status">
              {busy
                ? 'Comparing main notes…'
                : list.length + ' ' + (list.length === 1 ? 'pair' : 'pairs')}
            </span>
            <PageButtons
              label="connection suggestions"
              page={page}
              total={Math.ceil(list.length / pageSize)}
              jump={(p) => select(pageSize * p)}
            />
          </div>
          {ranking}
          <LinkAdvisor
            from={start}
            candidates={(!list.length && !query && filter === 'suggestions' && !busy
              ? (found ?? [])
              : list
            )
              .slice(page * pageSize, (page + 1) * pageSize)
              .map((hit) => hit.n)}
            onReview={(note, reason) => {
              select(list.findIndex((hit) => hit.n === note))
              show({ kind: 'describe', from: start.id, to: note.id, proposed: reason })
            }}
          />
          <div className="find-options" role="group" aria-label="Compare with">
            {list.slice(page * pageSize, page * pageSize + pageSize).map(({ n, ...reason }, i) => (
              <button
                type="button"
                key={n.id}
                aria-pressed={hit?.n.id === n.id}
                onClick={() => select(page * pageSize + i, true)}
              >
                <span aria-hidden="true" className="dot" style={{ background: color(n.tags[0]) }} />
                <span className="grow">
                  <strong>{n.title}</strong>
                  <small>{clue({ n, ...reason })}</small>
                </span>
              </button>
            ))}
          </div>
          <details className="find-method">
            <summary>How are pairs chosen?</summary>
            <p>
              Lumen looks for title mentions in note text and quoted passages, distinctive shared words,
              topics and mutual links. It scans up to 24,576 characters per passage, with vocabulary
              drawn from the first 8,192. The comparison runs on this device.
            </p>
            <p>
              By meaning uses a small English model on this device. It ranks up to 12 matches by the
              wording of the title and the first 1,600 characters of each note. A cited passage stands in
              for an empty note. Similar wording can express opposing ideas.
            </p>
            <p>
              Direct links in either direction are excluded. Across topics shows notes with different
              topic tags. Choose All unconnected main notes to browse beyond the suggestions. Only you
              decide which links to keep.
            </p>
          </details>
        </aside>
        <div className="find-detail" ref={details}>
          {hit ? (
            <Pair
              start={start}
              hit={hit}
              from={from}
              to={to}
              position={index}
              query={query}
              total={list.length}
              move={move}
              reverse={reverse}
              link={link}
              explain={explain}
            />
          ) : (
            <div className="panel stack find-blank">
              <Lightbulb size={26} />
              {busy ? (
                <h2>Comparing your notes…</h2>
              ) : found?.length ? (
                <>
                  <h2>{unavailable ? 'The local model could not open' : 'No pairs match this view'}</h2>
                  <p>Look through all unconnected main notes to find a connection of your own.</p>
                  <button
                    className="btn"
                    onClick={() => {
                      setQuery('')
                      changeFilter('all')
                    }}
                  >
                    Show all unconnected
                  </button>
                </>
              ) : (
                <>
                  <h2>
                    {allowed.concealed ? 'No suggestions available' : 'All main notes already connected'}
                  </h2>
                  <p>
                    {allowed.concealed
                      ? 'Hidden study material stays out of suggestions until you reveal it.'
                      : 'This note has a direct link with every other main note in the library.'}
                  </p>
                  <button className="btn" onClick={() => go('atlas', start.id)}>
                    Explore Connections
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function Discover() {
  const { data, id, edit, go } = useWorkspace()
  const { byId } = indexIdeas(data.notes)
  const allowed = useVisibility()
  const start = byId.get(id) ?? [...byId.values()].find(allowed.note)
  return start && byId.size > 1 ? (
    <Explore key={start.id} start={start} />
  ) : (
    <div className="page discovery stack">
      <header className="find-intro">
        <button className="inline-action" onClick={() => go('atlas')}>
          <ArrowLeft size={15} /> Connections
        </button>
        <h1>Find connections</h1>
        <p>
          {byId.size > 1
            ? 'Hidden study material stays out of suggestions until you reveal it.'
            : 'Add two main notes to compare their words, tags and links.'}
        </p>
      </header>
      {byId.size > 1 && (
        <NoteSelect
          items={[...byId.values()]}
          label="Starting main note"
          optional
          emptyLabel="Choose a main note"
          choose={(id) => go('discover', id)}
        />
      )}
      <button className="btn primary" style={{ alignSelf: 'start' }} onClick={() => edit()}>
        New main note
      </button>
    </div>
  )
}
