import { useStudyKeys } from './navigation/useStudyKeys'
import { LinkLabel, DescribeButton } from './LinkLabel'
import { searchDescriptions } from './descriptions'
import { modifierKey } from './utils'
import { ArrowLeftRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, useId } from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import { remarkStudyMath, mathComponents } from './math/markdown'
import {
  CircleHelp,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  History,
  ChevronRight,
  FileText,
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
import { byDate, color, noteCard, relative, replace, useWorkspace } from './context'
import { editable, uid } from './utils'
import { indexNotes, normalize, wiki } from './links'
import { useSuggestions } from './discovery/useSuggestions'
import { clue } from './discovery/rank'
import { saveNote, deleteNote, setNoteLink } from './versions'
import { rankedMatches, titleMatches } from './search'
import { Paged, PageButtons } from './Paged'
import type { Note, Source } from './types'
import { canPractice } from './recall/scheduler'
import { Tag } from './Desk'
import './notes.css'
import { ExtractAction, ExtractionSummary, hasOpenEdit } from './zettel/Extract'
import { saveIdea, type Extraction } from './zettel/passages'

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

export function NoteForm({
  draft,
  extraction,
  onDraft,
  onFinish,
}: {
  draft: Partial<Note>
  extraction?: Extraction
  onDraft: (draft: Partial<Note>) => void
  onFinish: (savedId?: string) => void
}) {
  const { data, write, page, openNote } = useWorkspace()
  const [move, setMove] = useState(false)
  const [keepSource, setKeepSource] = useState(true)
  const source = keepSource ? draft.source : undefined
  const [title, setTitle] = useState(draft.title ?? '')
  const [body, setBody] = useState(draft.body ?? '')
  const [question, setQuestion] = useState(draft.question ?? '')
  const [asking, setAsking] = useState(!!draft.question)
  const cue = useRef<HTMLTextAreaElement>(null)
  const [tags, setTags] = useState(draft.tags?.join(', ') ?? '')
  const [links, setLinks] = useState(draft.links ?? [])
  const [query, setQuery] = useState('')
  const [list, setList] = useState(false)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [cursor, setCursor] = useState(0)
  const [idx, setIdx] = useState(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const initial = useRef(true)
  useEffect(() => {
    if (initial.current) {
      initial.current = false
      return
    }
    onDraft({
      ...draft,
      title,
      body,
      question,
      source,
      tags: tags.split(',').map((t) => t.trim()),
      links,
    })
  }, [title, body, question, tags, links, source])
  const old = data.notes.find((n) => n.id === draft.id)
  const options = useMemo(
    () => data.notes.filter((n) => n.id !== draft.id).sort(byDate),
    [data.notes, draft.id],
  )
  const match = body.slice(0, cursor).match(/\[\[([^\[\]\n]*)$/)
  const choices = match ? titleMatches(options, match[1], 5) : []
  const linked = useMemo(() => new Set(links), [links])
  const linkedNotes = useMemo(() => options.filter((n) => linked.has(n.id)), [linked, options])
  function insert(n: Note) {
    if (!match) return
    const start = cursor - match[0].length
    const text = '[[' + n.title + ']]'
    setBody(body.slice(0, start) + text + body.slice(cursor).replace(/^\]\]/, ''))
    setCursor(0)
    requestAnimationFrame(() => {
      area.current?.focus()
      area.current?.setSelectionRange(start + text.length, start + text.length)
    })
  }
  function save() {
    const label =
      title.trim() ||
      body
        .trim()
        .split('\n')[0]
        .replace(/^#+\s*/, '')
        .slice(0, 85)
    if (!label) return setError('Give your idea a title or write a note first.')
    if (/[\[\]\n]/.test(label))
      return setError('Use a title without square brackets so you can link to it.')
    if (options.some((n) => normalize(n.title) === normalize(label)))
      return setError('A note already uses this title. Give this idea a unique name.')
    if (extraction) {
      if (move && !title.trim()) return setError('Give the link a title before replacing the passage.')
      if (!body.trim()) return setError('Write the idea in the note before saving.')
      if (!data.notes.includes(extraction.parent))
        return setError('The original note has changed. Reopen it before extracting this passage.')
      if (move && (!extraction.passage.span || hasOpenEdit(extraction.parent.id)))
        return setError(
          'The original cannot be changed right now. Uncheck replacement to save a separate idea.',
        )
    }
    const note: Note = {
      ...draft,
      source,
      id: draft.id ?? uid(),
      title: label,
      body: body.trim(),
      question: question.trim() || undefined,
      links,
      tags: [
        ...new Set(
          tags
            .split(',')
            .map((t) => t.trim().replace(/^#/, ''))
            .filter(Boolean),
        ),
      ],
      created: draft.created ?? Date.now(),
      updated: Date.now(),
    }
    write((d) => (extraction ? saveIdea(d, extraction, note, move) : saveNote(d, old, note)))
    onFinish(note.id)
    if (page === 'notes') openNote(note.id)
  }
  return (
    <form
      className={extraction ? 'note-form stack extracting' : 'note-form stack'}
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          if (!e.repeat) save()
        }
      }}
    >
      <h2>{extraction ? 'Extract an idea' : draft.id ? 'Edit note' : 'New note'}</h2>
      <input
        className="note-title-input"
        autoFocus
        value={title}
        placeholder="Give this idea a title"
        aria-label="Note title"
        onChange={(e) => setTitle(e.target.value)}
      />
      {extraction && (
        <ExtractionSummary
          origin={extraction}
          title={title}
          move={move}
          setMove={setMove}
          keepSource={keepSource}
          setKeepSource={setKeepSource}
        />
      )}
      {draft.source && !extraction && (
        <div className="source-quote">
          {draft.source.quote ||
            (data.books.find((b) => b.id === draft.source?.bookId)?.title ?? 'Source') +
              ' · ' +
              draft.source.page}
        </div>
      )}
      {asking && (
        <div className="note-question stack">
          <div className="between">
            <label htmlFor="note-question">Recall question</label>
            <button
              type="button"
              className="icon-btn"
              title="Remove question"
              aria-label="Remove recall question"
              onClick={() => {
                setQuestion('')
                setAsking(false)
              }}
            >
              <X size={15} />
            </button>
          </div>
          <textarea
            id="note-question"
            ref={cue}
            rows={2}
            value={question}
            maxLength={4000}
            placeholder="What would you like to remember about this idea?"
            onChange={(event) => setQuestion(event.target.value)}
          />
          <small>Used in Flow and on the front of new cards. Existing cards stay as written.</small>
        </div>
      )}
      <div className="composer">
        <label htmlFor="note-text">Note</label>
        {preview ? (
          <Body preview text={body || 'Nothing to preview yet.'} />
        ) : (
          <textarea
            ref={area}
            id="note-text"
            rows={7}
            value={body}
            placeholder="Explain one idea in your own words. Type [[ to link notes."
            onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
            onChange={(e) => {
              setBody(e.target.value)
              setCursor(e.target.selectionStart)
              setIdx(0)
            }}
            onKeyDown={(e) => {
              if (!choices.length || e.metaKey || e.ctrlKey) return
              if (['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(e.key)) {
                e.preventDefault()
                e.stopPropagation()
                if (e.key === 'Escape') setCursor(0)
                else if (e.key === 'Enter') insert(choices[idx] ?? choices[0])
                else setIdx((idx + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length)
              }
            }}
          />
        )}
        <button
          type="button"
          className="inline-action preview-toggle"
          onClick={() => setPreview(!preview)}
        >
          {preview ? 'Write' : 'Preview'}
        </button>
        {!preview && choices.length > 0 && (
          <div className="wikichoices panel">
            {choices.map((n, i) => (
              <button
                key={n.id}
                type="button"
                className={idx === i ? 'selected' : ''}
                onClick={() => insert(n)}
              >
                <FileText size={15} />
                {n.title}
              </button>
            ))}
          </div>
        )}
      </div>
      <label className="stack">
        Topics
        <input value={tags} placeholder="Memory, Psychology" onChange={(e) => setTags(e.target.value)} />
      </label>
      <div className="row wrap">
        {linkedNotes
          .filter((n) => n.id !== extraction?.parent.id)
          .map((n) => (
            <button
              type="button"
              key={n.id}
              className="btn small-btn"
              onClick={() => setLinks(links.filter((k) => k !== n.id))}
            >
              <span className="truncate">{n.title}</span>
              <X size={14} />
            </button>
          ))}
        <button className="inline-action" type="button" onClick={() => setList(!list)}>
          <Link2 size={16} />
          Link note
        </button>
        {!asking && (
          <button
            className="inline-action"
            type="button"
            onClick={() => {
              setAsking(true)
              requestAnimationFrame(() => cue.current?.focus())
            }}
          >
            <CircleHelp size={16} /> Add question
          </button>
        )}
      </div>
      {list && (
        <div className="link-picker">
          <input
            autoFocus
            aria-label="Search links"
            placeholder="Find a note…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                e.currentTarget.parentElement?.querySelector('button')?.click()
              }
            }}
          />
          {titleMatches(options, query, 8, linked).map((n) => (
            <button
              type="button"
              key={n.id}
              onClick={() => {
                setLinks([...links, n.id])
                setList(false)
                setQuery('')
              }}
            >
              <Plus size={14} />
              {n.title}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="danger-text">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button className="btn" type="button" onClick={() => onFinish()}>
          Cancel
        </button>
        <button className="btn primary">
          Save note<kbd aria-hidden="true">{modifierKey} ↵</kbd>
        </button>
      </div>
    </form>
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

export function NoteDetail({ n, toList }: { n: Note; toList: () => void }) {
  const { data, edit, openNote, card, write, show, go, review, toast } = useWorkspace()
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
    show({
      kind: 'confirm',
      title: 'Delete this note?',
      description:
        '“' +
        n.title +
        '” and its map links will be removed. Your cards and books will stay. You can recover recent deletions from Note history in Settings. History is included in backups.' +
        (data.flow?.noteId === n.id && data.flow.step < 4
          ? ' This also ends the open Flow session and removes its response.'
          : ''),
      label: 'Delete note',
      action: () => {
        write((d) => deleteNote(d, n.id))
        go('notes')
      },
    })
  }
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
          <ExtractAction note={n} />
          <button className="btn small-btn primary" onClick={() => card(noteCard(n))}>
            <Layers size={15} />
            Make card
          </button>
        </div>
      </div>
      <div className="note-headline">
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
      {n.question && (
        <div className="note-question">
          <div className="eyebrow">
            <CircleHelp size={14} />
            Recall question
          </div>
          <p>{n.question}</p>
        </div>
      )}
      {n.source && <Citation source={n.source} />}
      <Body text={n.body} />
      <div className="connection-area stack">
        <div className="between">
          <h3>Linked notes · {forward.length}</h3>
          <button className="inline-action" onClick={() => edit({ links: [n.id], tags: n.tags })}>
            <Plus size={15} />
            New linked note
          </button>
        </div>
        <Paged label="linked notes" items={forward}>
          {(m) => (
            <div className="row note-related" key={m.id}>
              <Destination here={n} there={m} />
              <DescribeButton here={n} there={m} direction="out" />
              {n.links.includes(m.id) && !wikiTitles.has(normalize(m.title)) && (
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
                      toast('Connection added')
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

export default function Notes() {
  const { data, id, edit, openNote, go, active, card, show } = useWorkspace()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const tag = id.startsWith('tag:') ? id.slice(4) : id ? filter : ''
  useEffect(() => {
    if (id.startsWith('tag:') || !id) {
      setFilter(id.slice(4))
      setQuery('')
    }
  }, [id])
  const { outgoing } = indexNotes(data.notes)
  const [browse, setBrowse] = useState<{ id: string; page: number }>()
  const browsing = browse?.id === id
  const compact = () => Boolean(document.querySelector<HTMLElement>('.note-return')?.offsetWidth)
  const ordered = useMemo(
    () =>
      data.notes
        .filter((n) => !tag || n.tags.includes(tag))
        .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byDate(a, b)),
    [data.notes, tag],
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
      setFilter('')
      setQuery('')
    }
  }, [id, focus])
  const size = 100
  const selected = focus && !(browsing && query) ? list.indexOf(focus) : -1
  const last = Math.max(0, Math.ceil(list.length / size) - 1)
  const page = browsing ? Math.min(browse.page, last) : Math.max(0, Math.floor(selected / size))
  const current = selected >= 0 && Math.floor(selected / size) === page ? focus : list[page * size]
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
    } else if (e.key === 'u') {
      e.preventDefault()
      if (!e.repeat) go('discover', current.id)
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
          <h1 className="truncate">{tag || 'Notes'}</h1>
          <button
            className="icon-btn"
            style={{ marginLeft: 'auto' }}
            title="Import or export Markdown"
            aria-label="Import or export Markdown"
            onClick={() => show({ kind: 'markdown' })}
          >
            <ArrowLeftRight size={17} />
          </button>
          <button className="btn primary small-btn" onClick={() => edit(tag ? { tags: [tag] } : {})}>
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
              <span className="truncate">{n.body || n.source?.quote || 'Empty note'}</span>
              <span className="between">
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
              {data.notes.length ? 'No matching notes' : 'Create your first idea above.'}
            </p>
          )}
        </div>
      </section>
      {current ? (
        <NoteDetail key={current.id} n={current} toList={toList} />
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
