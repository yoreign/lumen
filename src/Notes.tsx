import { NoteMaps, SynthesisOrigin, TopicStudy } from './maps/NoteMaps'
import { useStudyKeys } from './navigation/useStudyKeys'
import { LinkLabel, DescribeButton } from './LinkLabel'
import { searchDescriptions } from './descriptions'
import { ArrowLeftRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useState, useId } from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import { remarkStudyMath, mathComponents } from './math/markdown'
import {
  CircleHelp,
  Inbox,
  Feather,
  CheckCheck,
  Undo2,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  History,
  ChevronRight,
  Layers,
  Link2,
  Plus,
  PenLine,
  Pin,
  PanelsTopLeft,
  Search,
  Trash2,
  Waypoints,
  X,
  Unlink,
  Lightbulb,
  NotebookPen,
  Moon,
} from 'lucide-react'
import { byDate, color, noteCard, relative, replace, useWorkspace, useSelectedNote } from './context'
import { afterSave } from './drafts'
import { editable } from './utils'
import { indexNotes, normalize, wiki } from './links'
import { useSuggestions } from './discovery/useSuggestions'
import { clue } from './discovery/rank'
import { setNoteLink, saveNote } from './versions'
import { inInbox, isCapture, jot, roleNames, roleOf } from './zettel/roles'
import { rankedMatches } from './search'
import { Paged, PageButtons } from './Paged'
import type { Note, Source } from './types'
import { canPractice } from './recall/scheduler'
import { Tag } from './Desk'
import './notes.css'
import { ExtractAction } from './zettel/Extract'

function notePreview(n: Note) {
  if (isCapture(n) && n.body === n.title) return n.source?.quote
  return n.body || n.source?.quote || 'Empty note'
}

export function Body({ text, preview = false }: { text: string; preview?: boolean }) {
  const { data, openNote, edit } = useWorkspace()
  return (
    <div className="prose">
      <Markdown
        remarkPlugins={[gfm, remarkStudyMath]}
        components={{
          ...mathComponents,
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ href, children }) => {
            if (href?.startsWith('#wiki-')) {
              let title
              try {
                title = decodeURIComponent(href.slice(6))
              } catch {
                return <>{children}</>
              }
              const n = indexNotes(data.notes).byName.get(normalize(title))
              if (preview) return <span>{title}</span>
              return (
                <button
                  type="button"
                  className="wiki-link"
                  title={n ? 'Open note' : 'Create linked note'}
                  onClick={() => (n ? openNote(n.id) : edit({ title }))}
                >
                  {title}
                  {!n && ' +'}
                </button>
              )
            }
            return href && /^(https?:|mailto:)/i.test(href) ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <>{children}</>
            )
          },
        }}
      >
        {text.replace(
          wiki,
          (_, name: string) =>
            '[link](#wiki-' +
            encodeURIComponent(name.trim().replace(/[\uD800-\uDFFF]/gu, '�'))
              .replaceAll('(', '%28')
              .replaceAll(')', '%29') +
            ')',
        )}
      </Markdown>
    </div>
  )
}

export function Citation({ source: s }: { source: Source }) {
  const { data, openSource } = useWorkspace()
  const b = data.books.find((x) => x.id === s.bookId)
  return (
    <div className="source-quote">
      <p>{s.quote}</p>
      {b ? (
        <button className="inline-action" type="button" onClick={() => openSource(s)}>
          <BookOpen size={15} />
          <span className="truncate">
            {b.title} · {b.format === 'pdf' ? 'p.' : '§'} {s.page}
          </span>
          <ArrowUpRight size={14} />
        </button>
      ) : (
        <span className="muted">Source removed</span>
      )}
    </div>
  )
}

function Destination({
  here,
  there,
  incoming = false,
}: {
  here: Note
  there: Note
  incoming?: boolean
}) {
  const id = useId()
  const { openNote } = useWorkspace()
  const Icon = incoming ? ArrowUpRight : Link2
  return (
    <div className="note-destination grow">
      <button className="related-line" aria-describedby={id} onClick={() => openNote(there.id)}>
        <Icon size={15} /> {there.title}
      </button>
      <div id={id}>
        <LinkLabel here={here} there={there} reason direction={incoming ? 'in' : 'out'} />
      </div>
    </div>
  )
}

export function NoteDetail({
  n,
  toList,
  afterFile,
}: {
  n: Note
  toList: () => void
  afterFile?: () => void
}) {
  const { data, edit, openNote, card, write, show, go, review, toast, store, active } = useWorkspace()
  const index = indexNotes(data.notes)
  const wikiTitles = useMemo(
    () => new Set([...n.body.matchAll(wiki)].map((m) => normalize(m[1]))),
    [n.body],
  )
  const forward = index.outgoing.get(n.id) ?? []
  const back = index.incoming.get(n.id) ?? []
  const recommended = useSuggestions(n, data.notes) ?? []
  const cards = data.cards.filter((c) => c.noteId === n.id)
  const playable = cards.filter((c) => canPractice(c))
  function update(partial: Partial<Note>) {
    write((d) => ({ ...d, notes: replace(d.notes, { ...n, ...partial }) }))
  }
  function remove() {
    show({ kind: 'removeNote', id: n.id })
  }
  function file() {
    write((d) => saveNote(d, n, { ...n, filed: !n.filed || undefined, updated: Date.now() }))
    if (!n.filed) afterFile?.()
    afterSave(store, () => toast(n.filed ? 'Returned to inbox' : 'Filed in Notes'))
  }
  useStudyKeys(active && isCapture(n), (e) => {
    if (
      e.key !== 'f' ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      editable(e.target) ||
      !document.querySelector('.note-detail')?.getClientRects().length
    )
      return
    e.preventDefault()
    if (!e.repeat) file()
  })
  return (
    <article className="note-detail stack">
      <div className="between wrap">
        <div className="row">
          <button
            className="icon-btn note-return"
            title="Notes list"
            aria-label="Notes list"
            onClick={toList}
          >
            <ArrowLeft size={18} />
          </button>
          <button
            className="icon-btn"
            title={n.pinned ? 'Unpin' : 'Pin'}
            aria-label={n.pinned ? 'Unpin' : 'Pin'}
            onClick={() => update({ pinned: !n.pinned })}
          >
            <Pin size={17} fill={n.pinned ? 'currentColor' : 'none'} />
          </button>
          <button
            className="icon-btn"
            title="Add to Studio (P)"
            aria-label="Add to Studio"
            onClick={() => show({ kind: 'pin', material: { noteId: n.id } })}
          >
            <PanelsTopLeft size={17} />
          </button>
          <button
            className="icon-btn"
            title="Note history"
            aria-label="Note history"
            onClick={() => show({ kind: 'history', id: n.id })}
          >
            <History size={17} />
          </button>
          <button className="icon-btn" title="Delete note" aria-label="Delete note" onClick={remove}>
            <Trash2 size={17} />
          </button>
          <button
            className="icon-btn"
            title="Show in Atlas"
            aria-label="Show in Atlas"
            onClick={() => go('atlas', n.id)}
          >
            <Waypoints size={18} />
          </button>
          <button
            className="icon-btn"
            title="Study in Flow"
            aria-label="Study in Flow"
            onClick={() => go('flow', n.id)}
          >
            <Moon size={17} />
          </button>
        </div>
        <div className="row">
          <button className="btn small-btn" onClick={() => edit(n)}>
            <PenLine size={15} />
            Edit
          </button>
          <ExtractAction note={n} afterFile={afterFile} />
          <button
            className={'btn small-btn' + (isCapture(n) ? '' : ' primary')}
            onClick={() => card(noteCard(n))}
          >
            <Layers size={15} />
            Make card
          </button>
        </div>
      </div>
      <div className="note-headline">
        {isCapture(n) && (
          <div className="between wrap capture-role">
            <span className="eyebrow">
              {n.role === 'fleeting' ? <Feather size={15} /> : <BookOpen size={15} />}
              {roleNames[roleOf(n)]}
              {n.filed ? ' · Filed' : ' · Inbox'}
            </span>
            <button
              className="inline-action"
              title={
                n.filed
                  ? 'Review this again in the inbox (F)'
                  : 'Keep the note and remove it from your inbox (F)'
              }
              aria-keyshortcuts="F"
              onClick={file}
            >
              {n.filed ? (
                <>
                  <Undo2 size={15} />
                  Return to inbox
                </>
              ) : (
                <>
                  <CheckCheck size={16} />
                  File note
                </>
              )}
            </button>
          </div>
        )}
        <h1>{n.title}</h1>
        <div className="row wrap">
          {n.tags.map((t) => (
            <button key={t} onClick={() => go('notes', 'tag:' + t)}>
              <Tag name={t} />
            </button>
          ))}
          <span>Edited {relative(n.updated)}</span>
        </div>
      </div>
      <SynthesisOrigin noteId={n.id} />
      {n.question && (
        <div className="note-question">
          <div className="eyebrow">
            <CircleHelp size={14} />
            Recall question
          </div>
          <p>{n.question}</p>
          {(!data.forecast?.active || data.forecast.active.noteId === n.id) && (
            <button
              className="inline-action"
              aria-keyshortcuts="Q"
              onClick={() => show({ kind: 'forecast', noteId: n.id })}
            >
              {data.forecast?.active ? 'Open one-day check' : 'Predict tomorrow’s recall'} <kbd>Q</kbd>
            </button>
          )}
        </div>
      )}
      {n.source && <Citation source={n.source} />}
      {(!isCapture(n) || n.body !== n.title) && <Body text={n.body} />}
      <NoteMaps noteId={n.id} />
      <div className="connection-area stack">
        <div className="between wrap">
          <h3>Linked notes · {forward.length}</h3>
          <div className="row wrap">
            {data.notes.length > 1 && (
              <button
                className="inline-action"
                title="Link an existing note (L)"
                aria-keyshortcuts="L"
                onClick={() => show({ kind: 'linkNote', id: n.id })}
              >
                <Link2 size={15} />
                Link existing
              </button>
            )}
            <button className="inline-action" onClick={() => edit({ links: [n.id], tags: n.tags })}>
              <Plus size={15} />
              New linked note
            </button>
          </div>
        </div>
        <Paged label="linked notes" items={forward}>
          {(m) => (
            <div className="row note-related" key={m.id}>
              <Destination here={n} there={m} />
              <DescribeButton here={n} there={m} direction="out" />
              {n.links.includes(m.id) &&
                (!wikiTitles.has(normalize(m.title)) || index.byName.get(normalize(m.title)) !== m) && (
                  <button
                    className="icon-btn"
                    title="Unlink"
                    aria-label={'Unlink ' + m.title}
                    onClick={() => write((d) => setNoteLink(d, n.id, m.id, false))}
                  >
                    <Unlink size={14} />
                  </button>
                )}
            </div>
          )}
        </Paged>
        <h3>Backlinks · {back.length}</h3>
        <Paged label="backlinks" items={back}>
          {(m) => (
            <div className="row note-related" key={m.id}>
              <Destination here={n} there={m} incoming />
              <DescribeButton here={n} there={m} direction="in" />
            </div>
          )}
        </Paged>
        {data.notes.length > index.adjacent.get(n.id)!.size + 1 && (
          <>
            <div className="between wrap">
              <h3 className="row">
                <Lightbulb size={16} />
                Possible connections
              </h3>
              <button
                className="inline-action"
                title="Discover connections (U)"
                onClick={() => go('discover', n.id)}
              >
                Discover <ArrowUpRight size={15} />
              </button>
            </div>
            {recommended.map((hit) => {
              const m = hit.n
              return (
                <div className="between" key={m.id}>
                  <button className="related-line" onClick={() => openNote(m.id)}>
                    {m.title}
                  </button>
                  <span className="muted truncate">{clue(hit)}</span>
                  <button
                    title={'Connect ' + n.title + ' to ' + m.title}
                    className="btn small-btn"
                    onClick={() => {
                      write((d) => setNoteLink(d, n.id, m.id))
                      afterSave(store, () => toast('Connection added'))
                    }}
                  >
                    <Plus size={14} />
                    Link
                  </button>
                </div>
              )
            })}
          </>
        )}
        {cards.length > 0 && (
          <>
            <div className="between">
              <h3>Flashcards · {cards.length}</h3>
              {playable.length > 0 && (
                <button
                  className="inline-action"
                  onClick={() => review({ ids: playable.map((c) => c.id), practice: true })}
                >
                  Practice <ChevronRight size={15} />
                </button>
              )}
            </div>
            <Paged label="cards for this note" items={cards}>
              {(c) => (
                <button key={c.id} className="related-line" onClick={() => card(c)}>
                  <Layers size={16} />
                  {c.front}
                </button>
              )}
            </Paged>
          </>
        )}
      </div>
    </article>
  )
}

export default function Notes({ reopened }: { reopened: number }) {
  const { data, id, edit, openNote, go, active, card, show } = useWorkspace()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [lastType, setType] = useState('')
  const viewing = id === 'inbox:' ? 'inbox' : id.startsWith('kind:') ? id.slice(5) : undefined
  const type = viewing ?? (id && !id.startsWith('tag:') ? lastType : '')
  const inboxSize = useMemo(() => data.notes.filter(inInbox).length, [data.notes])
  function changeType(value: string) {
    setQuery('')
    setBrowse(undefined)
    go('notes', value === 'inbox' ? 'inbox:' : value ? 'kind:' + value : '')
  }
  const tag = id.startsWith('tag:') ? id.slice(4) : id ? filter : ''
  useEffect(() => {
    if (id.startsWith('tag:') || !id || viewing !== undefined) {
      setFilter(id.startsWith('tag:') ? id.slice(4) : '')
      setType(viewing ?? '')
      setQuery('')
    }
  }, [id])
  const { outgoing } = indexNotes(data.notes)
  const [browse, setBrowse] = useState<{ id: string; page: number }>()
  // Cmd/Ctrl K can reopen the current URL while another search result is
  // displayed. Reveal that note without losing its enclosing topic.
  useLayoutEffect(() => {
    setBrowse(undefined)
    setQuery('')
  }, [reopened])
  const browsing = browse?.id === id
  const compact = () => Boolean(document.querySelector<HTMLElement>('.note-return')?.offsetWidth)
  const ordered = useMemo(
    () =>
      data.notes
        .filter(
          (n) =>
            (!tag || n.tags.includes(tag)) &&
            (!type || (type === 'inbox' ? inInbox(n) : roleOf(n) === type)),
        )
        .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byDate(a, b)),
    [data.notes, tag, type],
  )
  const list = useMemo(() => {
    if (!query.trim()) return ordered
    const rank = rankedMatches<Note>(query)
    for (const n of ordered)
      rank.add(
        n.title,
        () => [n.body, n.question, n.tags.join(' '), n.source?.quote, searchDescriptions(n)].join(' '),
        () => n,
      )
    return rank.results()
  }, [ordered, query])
  function pick(next: string) {
    setBrowse(undefined)
    openNote(next)
  }
  const focus = data.notes.find((n) => n.id === id)
  // An edit can remove the active note from the current query or topic.
  // Changing the search itself must still be allowed to narrow the results.
  useEffect(() => {
    if (focus && !list.includes(focus)) {
      if (tag && !focus.tags.includes(tag)) setFilter('')
      if (type && !ordered.includes(focus)) setType('')
      setQuery('')
    }
  }, [id, focus])
  const size = 100
  const selected = focus && !(browsing && query) ? list.indexOf(focus) : -1
  const last = Math.max(0, Math.ceil(list.length / size) - 1)
  const page = browsing ? Math.min(browse.page, last) : Math.max(0, Math.floor(selected / size))
  const current = selected >= 0 && Math.floor(selected / size) === page ? focus : list[page * size]
  useSelectedNote(current?.id, tag)
  const toList = () => setBrowse({ id, page })
  function jump(next: number) {
    if (matchMedia('(max-width:775px), (min-width:901px) and (max-width:978px)').matches)
      setBrowse({ id, page: next })
    else pick(list[next * size].id)
  }
  useStudyKeys(active, (e) => {
    if (editable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === '/') {
      e.preventDefault()
      const input = document.querySelector<HTMLInputElement>('#notes-query')
      if (input && !input.clientHeight) {
        toList()
        requestAnimationFrame(() => input.focus())
      } else input?.focus()
    }
    if (!current) return
    if (e.key === 'j' || e.key === 'k') {
      e.preventDefault()
      const next =
        list[Math.min(list.length - 1, Math.max(0, list.indexOf(current) + (e.key === 'j' ? 1 : -1)))]
      if (next) pick(next.id)
    } else if (e.key === 'q') {
      e.preventDefault()
      if (!e.repeat) show({ kind: 'forecast', noteId: current.id })
    } else if (e.key === 'l' && data.notes.length > 1) {
      e.preventDefault()
      if (!e.repeat) show({ kind: 'linkNote', id: current.id })
    } else if (e.key === 'u') {
      e.preventDefault()
      if (!e.repeat) go('discover', current.id)
    } else if (e.key === 't') {
      e.preventDefault()
      if (!e.repeat) show({ kind: 'placeOnMap', noteIds: [current.id] })
    } else if (e.key === 'p') {
      e.preventDefault()
      show({ kind: 'pin', material: { noteId: current.id } })
    } else if (e.key === 'e') {
      e.preventDefault()
      edit(current)
    } else if (e.key === 'c') {
      e.preventDefault()
      card(noteCard(current))
    } else if (e.key === 'Escape' && id) {
      if (compact()) toList()
      else go('notes')
    }
  })
  useEffect(() => {
    document.querySelector('.notes-list [aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [id, page, browsing])
  return (
    <div className={'notebook ' + (focus && !browsing ? 'note-open' : '')}>
      <section className="notes-index">
        <div className="between">
          <h1 className="truncate">{tag || (type === 'inbox' ? 'Inbox' : 'Notes')}</h1>
          <button
            className="icon-btn"
            style={{ marginLeft: 'auto' }}
            title="Import or export Markdown"
            aria-label="Import or export Markdown"
            onClick={() => show({ kind: 'markdown' })}
          >
            <ArrowLeftRight size={17} />
          </button>
          <button className="btn primary small-btn" onClick={() => edit()}>
            <Plus size={16} />
            New note
          </button>
        </div>
        <label className="row field-search">
          <Search size={16} />
          <input
            value={query}
            id="notes-query"
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' && list[0]) {
                e.preventDefault()
                pick(list[0].id)
                e.currentTarget.blur()
              }
              if (e.key === 'Escape') {
                setQuery('')
                setBrowse(undefined)
                e.currentTarget.blur()
              }
            }}
            placeholder="Search notes"
            aria-label="Search notes"
            onChange={(e) => {
              setBrowse({ id, page: 0 })
              setQuery(e.target.value)
            }}
          />
        </label>
        {!tag && (
          <div className="row note-views">
            <select
              value={type}
              aria-label="Filter note type"
              onChange={(e) => changeType(e.target.value)}
            >
              <option value="">All notes</option>
              <option value="inbox">Inbox</option>
              <option value="main">Main notes</option>
              <option value="reference">Reference notes</option>
              <option value="fleeting">Fleeting notes</option>
            </select>
            {type === 'inbox' ? (
              <button className="inline-action" onClick={() => show(jot())}>
                <Feather size={15} />
                Jot a thought
              </button>
            ) : (
              <button
                className="inline-action"
                title="Unfiled captures (G I)"
                onClick={() => changeType('inbox')}
              >
                <Inbox size={16} /> Inbox <b>{inboxSize}</b>
              </button>
            )}
          </div>
        )}
        {tag && <TopicStudy topic={tag} notes={list} />}
        {tag && (
          <button className="inline-action" onClick={() => go('notes')}>
            <X size={15} />
            Clear topic
          </button>
        )}
        <PageButtons label="notes" page={page} total={Math.ceil(list.length / size)} jump={jump} />
        <div className="notes-list">
          {list.slice(page * size, (page + 1) * size).map((n) => (
            <button
              key={n.id}
              aria-current={current === n ? 'page' : undefined}
              onClick={() => pick(n.id)}
            >
              <span className="row">
                {n.pinned ? (
                  <Pin size={14} />
                ) : (
                  <i className="dot" style={{ background: color(n.tags[0]) }} />
                )}
                <strong className="truncate">{n.title}</strong>
              </span>
              {notePreview(n) && <span className="truncate">{notePreview(n)}</span>}
              <span className="between">
                {isCapture(n) ? roleNames[roleOf(n)] + ' · ' : ''}
                {relative(n.updated)}
                <span className="row">
                  <Link2 size={13} />
                  {outgoing.get(n.id)?.length ?? 0}
                </span>
              </span>
            </button>
          ))}
          {!list.length && (
            <p className="empty-state">
              {type === 'inbox' && !query
                ? 'Your inbox is clear. Jot a thought or write in a book’s margin.'
                : data.notes.length
                  ? 'No matching notes'
                  : 'Create your first idea above.'}
            </p>
          )}
        </div>
      </section>
      {current ? (
        <NoteDetail
          key={current.id}
          n={current}
          toList={toList}
          afterFile={
            type === 'inbox'
              ? () => {
                  const at = list.indexOf(current)
                  const next = list[at + 1] ?? list[at - 1]
                  if (next) pick(next.id)
                  else go('notes', 'inbox:')
                }
              : undefined
          }
        />
      ) : type === 'inbox' ? (
        <div className="empty-state">
          <Inbox size={30} />
          <h2>No captures waiting</h2>
          <p>Your filed references and fleeting notes are in All notes.</p>
          <button className="btn" onClick={() => changeType('')}>
            Show all notes
          </button>
        </div>
      ) : (
        <div className="empty-state">
          <NotebookPen size={32} />
          <h2>One idea per note</h2>
          <p>Capture a claim, then use [[links]] to connect it to another idea.</p>
          <button className="btn" onClick={() => edit()}>
            New note
          </button>
        </div>
      )}
    </div>
  )
}
