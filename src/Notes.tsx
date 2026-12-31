import { ReferenceShelf } from './zettel/ReferenceShelf'
import { Citation } from './zettel/Citation'
import { NoteSources } from './zettel/Sources'
import { RelatedFlashcards } from './zettel/RelatedFlashcards'
import { sourcesOf, marker, entryForSource, setFlag } from './zettel/references'
import { isMain } from './zettel/branches'
import { useAddresses } from './zettel/useAddresses'
import { Flag, GitBranch } from 'lucide-react'
import { NoteMaps, SynthesisOrigin, TopicStudy } from './maps/NoteMaps'
import { useStudyKeys } from './navigation/useStudyKeys'
import { LinkLabel, DescribeButton } from './LinkLabel'
import { searchDescriptions } from './descriptions'
import { ArrowLeftRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useState, useId, useRef } from 'react'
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
import { indexIdeas, indexNotes, normalize, wiki } from './links'
import { useSuggestions } from './discovery/useSuggestions'
import { clue } from './discovery/rank'
import { setNoteLink, saveNote } from './versions'
import { inInbox, isCapture, jot, noteLabel, roleNames, roleOf } from './zettel/roles'
import { topicLine } from './zettel/topics'
import { rankedMatches } from './search'
import { Paged, PageButtons } from './Paged'
import type { Note, Source } from './types'
import { canPractice } from './recall/scheduler'
import { Tag } from './Desk'
import './notes.css'
import { ExtractAction, selectedInArticle } from './zettel/Extract'

function notePreview(n: Note) {
  if (n.role === 'reference')
    return n.source?.quote.trim() && n.body !== n.source.quote ? n.body : undefined
  if (isCapture(n) && n.body === n.title) return n.source?.quote
  return n.body || n.source?.quote || 'Empty note'
}

export function Body({
  text,
  preview = false,
  sources = [],
  onSource,
}: {
  text: string
  preview?: boolean
  sources?: Source[]
  onSource?: (source: Source) => void
}) {
  const { data, openNote, edit } = useWorkspace()
  return (
    <div className="prose">
      <Markdown
        remarkPlugins={[gfm, remarkStudyMath]}
        components={{
          ...mathComponents,
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ href, children }) => {
            if (href?.startsWith('#source-')) {
              const number = Number(href.slice(8))
              if (!Number.isInteger(number) || !sources[number - 1]) return <>{children}</>
              return preview ? (
                <sup>{number}</sup>
              ) : (
                <button
                  type="button"
                  className="source-reference"
                  value={number}
                  aria-label={'Open source ' + number}
                  onClick={() => {
                    if (onSource) return onSource(sources[number - 1])
                    const item = document.getElementById('source-' + number)
                    item?.focus({ preventScroll: true })
                    item?.scrollIntoView({ block: 'nearest' })
                  }}
                >
                  {number}
                </button>
              )
            }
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
        {text
          .replace(marker, (m, i) => (sources[Number(i) - 1] ? '[' + i + '](#source-' + i + ')' : m))
          .replace(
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

export { Citation }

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
  const { data, openNote } = useWorkspace()
  const Icon = incoming ? ArrowUpRight : Link2
  return (
    <div className="note-destination grow">
      <button className="related-line" aria-describedby={id} onClick={() => openNote(there.id)}>
        <Icon size={15} /> {noteLabel(there, data.books)}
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
  const reference = n.role === 'reference'
  const wikiTitles = useMemo(
    () => new Set([...n.body.matchAll(wiki)].map((m) => normalize(m[1]))),
    [n.body],
  )
  const forward = index.outgoing.get(n.id) ?? []
  const back = [...(index.incoming.get(n.id) ?? [])]
  if (reference) {
    for (const idea of data.notes)
      if (
        isMain(idea) &&
        !back.includes(idea) &&
        sourcesOf(idea).some((s) => entryForSource(data, s)?.id === n.id)
      )
        back.push(idea)
  }
  const [addresses] = useAddresses()
  const parent = n.predecessor && index.byId.get(n.predecessor)
  const children = data.notes.filter((item) => item.predecessor === n.id)
  const selected = useRef('')
  const makeFlashcard = useRef<HTMLButtonElement>(null)
  const recommended = useSuggestions(n, data.notes) ?? []
  function update(partial: Partial<Note>) {
    write((d) => ({ ...d, notes: replace(d.notes, { ...n, ...partial }) }))
  }
  function remove() {
    show({ kind: 'removeNote', id: n.id })
  }
  function file() {
    const waiting = inInbox(n)
    if (n.role === 'reference') write((d) => setFlag(d, n.id, !waiting))
    else write((d) => saveNote(d, n, { ...n, filed: !n.filed || undefined, updated: Date.now() }))
    if (waiting) afterFile?.()
    afterSave(store, () =>
      toast(
        n.role === 'reference'
          ? waiting
            ? 'Flag removed'
            : 'Flagged for Inbox'
          : waiting
            ? 'Fleeting note filed'
            : 'Returned to Inbox',
      ),
    )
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
          <button
            className="icon-btn"
            title={'Delete ' + roleNames[roleOf(n)].toLowerCase()}
            aria-label={'Delete ' + roleNames[roleOf(n)].toLowerCase()}
            onClick={remove}
          >
            <Trash2 size={17} />
          </button>
          {isMain(n) && (
            <button
              className="icon-btn"
              title="Show in Connections"
              aria-label="Show in Connections"
              onClick={() => go('atlas', n.id)}
            >
              <Waypoints size={18} />
            </button>
          )}
          <button
            className="icon-btn"
            title="Study in Flow"
            aria-label="Study in Flow"
            onClick={() => go('flow', n.id)}
          >
            <Moon size={17} />
          </button>
        </div>
        <div className="row wrap note-buttons">
          <button className="btn small-btn" onClick={() => edit(n)}>
            <PenLine size={15} />
            {reference ? (n.body.trim() ? 'Edit comment' : 'Add comment') : 'Edit'}
          </button>
          <ExtractAction note={n} afterFile={afterFile} />
          <button
            className={'btn small-btn' + (isCapture(n) ? '' : ' primary')}
            ref={makeFlashcard}
            onPointerDown={() => {
              selected.current = selectedInArticle(makeFlashcard.current)
            }}
            onClick={(e) => {
              const text = (e.detail && selected.current) || selectedInArticle(makeFlashcard.current)
              selected.current = ''
              card(text && isMain(n) ? { ...noteCard(n), selection: text } : noteCard(n))
            }}
          >
            <Layers size={15} />
            Create flashcard
          </button>
        </div>
      </div>
      <div className={reference ? 'entry-heading' : 'note-headline'}>
        {isCapture(n) && (
          <div className="between wrap capture-role">
            <span
              className="eyebrow"
              role={reference ? 'heading' : undefined}
              aria-level={reference ? 2 : undefined}
            >
              {n.role === 'fleeting' ? <Feather size={15} /> : <BookOpen size={15} />}
              {roleNames[roleOf(n)]}
              {inInbox(n) ? ' · Inbox' : n.role === 'fleeting' ? ' · Filed' : ''}
            </span>
            <button
              className="inline-action"
              title={inInbox(n) ? 'Remove from Inbox (F)' : 'Add to Inbox (F)'}
              aria-keyshortcuts="F"
              onClick={file}
            >
              {n.role === 'reference' ? (
                <>
                  <Flag size={15} />
                  {n.flagged ? 'Remove flag' : 'Flag for Inbox'}
                </>
              ) : n.filed ? (
                <>
                  <Undo2 size={15} />
                  Return to Inbox
                </>
              ) : (
                <>
                  <CheckCheck size={16} />
                  File fleeting note
                </>
              )}
            </button>
          </div>
        )}
        {isMain(n) && (
          <div className="eyebrow note-kind">
            Main note {addresses && n.address ? ' · ' + n.address : ''}
          </div>
        )}
        {!reference && (
          <>
            <h1>{n.title}</h1>
            <div className="row wrap">
              {n.tags.map((t) => (
                <button key={t} onClick={() => go('notes', 'tag:' + t)}>
                  <Tag name={t} />
                </button>
              ))}
              {isMain(n) && <span>Created {new Date(n.created).toLocaleDateString()}</span>}
              <span>Edited {relative(n.updated)}</span>
            </div>
          </>
        )}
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
      {n.source && !isMain(n) && <Citation source={n.source} />}
      {(reference ? !!n.body.trim() : !isCapture(n) || n.body !== n.title) && (
        <Body text={n.body} sources={sourcesOf(n)} />
      )}
      {reference && (
        <div className="entry-meta">
          {!!n.tags.length && (
            <div className="row wrap entry-tags" role="group" aria-label="Topics">
              {n.tags.map((tag) => (
                <button key={tag} onClick={() => go('notes', 'tag:' + tag)}>
                  {'#' + tag}
                </button>
              ))}
            </div>
          )}
          <div className="between wrap">
            {n.source && data.books.some((b) => b.id === n.source?.bookId) && (
              <button
                className="inline-action"
                onClick={() => show({ kind: 'bookNotebook', id: n.source!.bookId, entryId: n.id })}
              >
                <BookOpen size={16} aria-hidden /> Open reference note
              </button>
            )}
            <span>Edited {relative(n.updated)}</span>
          </div>
        </div>
      )}
      {isMain(n) && (
        <>
          <NoteSources note={n} />
          <section className="idea-train stack">
            <div className="between wrap">
              <h3 className="row">
                <GitBranch size={16} /> Train of thought
              </h3>
              <button
                className="inline-action"
                onClick={() => edit({ predecessor: n.id, tags: n.tags })}
              >
                <Plus size={15} /> Build on this idea
              </button>
            </div>
            {parent && (
              <button className="related-line" onClick={() => openNote(parent.id)}>
                Continues from {parent.title}
              </button>
            )}
            {children.map((child) => (
              <button className="related-line" key={child.id} onClick={() => openNote(child.id)}>
                <GitBranch size={15} />
                {addresses && child.address ? child.address + ' · ' : ''}
                {child.title}
              </button>
            ))}
            {!parent && !children.length && (
              <p className="muted">Start a branch when another idea follows from this one.</p>
            )}
          </section>
          <NoteMaps noteId={n.id} />
        </>
      )}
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
            {isMain(n) && (
              <button className="inline-action" onClick={() => edit({ links: [n.id], tags: n.tags })}>
                <Plus size={15} />
                New linked main note
              </button>
            )}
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
                    aria-label={'Unlink ' + noteLabel(m, data.books)}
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
        {isMain(n) && indexIdeas(data.notes).byId.size > 1 && (
          <>
            <div className="between wrap">
              <h3 className="row">
                <Lightbulb size={16} />
                Possible connections
              </h3>
              <button
                className="inline-action"
                title="Find connections (U)"
                onClick={() => go('discover', n.id)}
              >
                Find connections <ArrowUpRight size={15} />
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
        <RelatedFlashcards note={n} />
      </div>
    </article>
  )
}

export default function Notes({ reopened }: { reopened: number }) {
  const { id } = useWorkspace()
  return id === 'kind:reference' ? <ReferenceShelf /> : <NotesList reopened={reopened} />
}
function NotesList({ reopened }: { reopened: number }) {
  const { data, id, edit, openNote, go, active, card, show, plan, review } = useWorkspace()
  const [addresses] = useAddresses()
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
  const tag = id.startsWith('tag:') ? id.slice(4).toLowerCase() : id ? filter : ''
  useEffect(() => {
    if (id.startsWith('tag:') || !id || viewing !== undefined) {
      setFilter(id.startsWith('tag:') ? id.slice(4).toLowerCase() : '')
      setType(viewing ?? '')
      setQuery('')
    }
  }, [id])
  const { outgoing } = indexNotes(data.notes)
  const books = useMemo(() => new Map(data.books.map((book) => [book.id, book])), [data.books])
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
        .sort(
          (a, b) =>
            Number(!!b.pinned) - Number(!!a.pinned) ||
            byDate(a, b) ||
            Number(isMain(b)) - Number(isMain(a)),
        ),
    [data.notes, tag, type],
  )
  const list = useMemo(() => {
    if (!query.trim()) return ordered
    const rank = rankedMatches<Note>(query)
    for (const n of ordered)
      rank.add(
        noteLabel(n, data.books),
        () =>
          [
            n.address,
            n.body,
            n.question,
            topicLine(n.tags),
            n.role === 'reference' && n.source ? books.get(n.source.bookId)?.title : '',
            ...sourcesOf(n).map((s) => s.quote),
            searchDescriptions(n),
          ].join(' '),
        () => n,
      )
    return rank.results()
  }, [ordered, query, books, data.books])
  function pick(next: string) {
    setBrowse(undefined)
    openNote(next)
  }
  const focus = data.notes.find((n) => n.id === id)
  const priorFocus = useRef(focus)
  // An edit can remove the active note from the current query or topic.
  // Changing the search itself must still be allowed to narrow the results.
  useLayoutEffect(() => {
    const previous = priorFocus.current
    priorFocus.current = focus
    if (focus && !list.includes(focus)) {
      // Filing from the post-save notice or a second tab should advance the
      // Inbox too. A deliberate jump to a different note still leaves it.
      if (type === 'inbox' && previous?.id === focus.id && inInbox(previous) && !inInbox(focus)) {
        if (list.length) pick(list[0].id)
        else go('notes', 'inbox:')
        return
      }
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
    } else if (e.key === 'u' && isMain(current)) {
      e.preventDefault()
      if (!e.repeat) go('discover', current.id)
    } else if (e.key === 't' && isMain(current)) {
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
      const selected = selectedInArticle(document.querySelector('.note-detail .note-buttons button'))
      card(
        selected && isMain(current) ? { ...noteCard(current), selection: selected } : noteCard(current),
      )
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
        {type === 'inbox' && plan.cards.length > 0 && (
          <button className="inbox-review" onClick={() => review()}>
            <Layers size={17} /> Review {plan.cards.length}{' '}
            {plan.cards.length === 1 ? 'flashcard' : 'flashcards'} <ChevronRight size={15} />
          </button>
        )}
        <div className="between note-index-heading">
          <h1>
            {tag ||
              (type === 'inbox'
                ? 'Inbox'
                : type === 'main'
                  ? 'Main notes'
                  : type === 'fleeting'
                    ? 'Fleeting notes'
                    : 'All notes')}
          </h1>
          <button
            className="icon-btn"
            style={{ marginLeft: 'auto' }}
            title="Import or export Markdown"
            aria-label="Import or export Markdown"
            onClick={() => show({ kind: 'markdown' })}
          >
            <ArrowLeftRight size={17} />
          </button>
          <button
            className="icon-btn new-specific-note"
            title={type === 'inbox' || type === 'fleeting' ? 'New fleeting note' : 'New main note'}
            aria-label={type === 'inbox' || type === 'fleeting' ? 'New fleeting note' : 'New main note'}
            onClick={() => (type === 'inbox' || type === 'fleeting' ? show(jot()) : edit())}
          >
            <Plus size={18} />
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
            Clear tag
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
                <strong className="truncate">
                  {addresses && n.address ? n.address + ' · ' : ''}
                  {n.role === 'reference' && !n.source?.quote.trim() && n.body.trim()
                    ? n.body
                    : noteLabel(n, data.books)}
                </strong>
              </span>
              {notePreview(n) && <span className="truncate">{notePreview(n)}</span>}
              {n.role === 'reference' && !!n.tags.length && (
                <span className="truncate">{topicLine(n.tags)}</span>
              )}
              <span className="between">
                {n.role === 'reference' && n.source && (n.source.quote.trim() || n.body.trim()) ? (
                  <span className="row">
                    <BookOpen size={13} aria-hidden />
                    <span className="sr-only">Reference entry</span>
                    <span className="truncate" dir="auto">
                      {books.get(n.source.bookId)?.title ?? 'Source removed'}
                    </span>
                    <span className="citation-location">
                      · {books.get(n.source.bookId)?.format === 'epub' ? 'Section' : 'Page'}{' '}
                      {n.source.page}
                    </span>
                  </span>
                ) : (
                  <span>
                    {isCapture(n) ? roleNames[roleOf(n)] + ' · ' : ''}
                    {relative(n.updated)}
                  </span>
                )}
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
                ? 'Your Inbox is clear. Jot a fleeting note or flag an entry in a book.'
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
          <h2>Inbox clear</h2>
          <p>Only flagged reference entries and unfiled fleeting notes appear here.</p>
          <button className="btn" onClick={() => changeType('')}>
            Show all notes
          </button>
        </div>
      ) : (
        <div className="empty-state">
          <NotebookPen size={32} />
          <h2>{type === 'fleeting' ? 'Catch a thought' : 'One idea per main note'}</h2>
          <p>
            {type === 'fleeting'
              ? 'Save a quick thought for your Inbox.'
              : 'Explain one idea in your own words. Type [[ to link it to another note.'}
          </p>
          <button className="btn" onClick={() => (type === 'fleeting' ? show(jot()) : edit())}>
            {type === 'fleeting' ? 'New fleeting note' : 'New main note'}
          </button>
        </div>
      )}
    </div>
  )
}
