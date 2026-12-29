import { modifierKey } from './utils'
import { ArrowLeftRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  FileText,
  Layers,
  Link2,
  Plus,
  PenLine,
  Pin,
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
import { normalize, related, removeNote, rename, suggestions, wiki } from './links'
import type { Note, Source } from './types'
import { canPractice } from './recall/scheduler'
import { Tag } from './Desk'
import './notes.css'

export function Body({ text, preview = false }: { text: string; preview?: boolean }) {
  const { data, openNote, edit } = useWorkspace()
  return (
    <div className="prose">
      <Markdown
        remarkPlugins={[gfm]}
        components={{
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ href, children }) => {
            if (href?.startsWith('#wiki-')) {
              let title
              try {
                title = decodeURIComponent(href.slice(6))
              } catch {
                return <>{children}</>
              }
              const n = data.notes.find((m) => normalize(m.title) === normalize(title))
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
            encodeURIComponent(name.trim()).replaceAll('(', '%28').replaceAll(')', '%29') +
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
  onDraft,
  onFinish,
}: {
  draft: Partial<Note>
  onDraft: (draft: Partial<Note>) => void
  onFinish: (saved?: boolean) => void
}) {
  const { data, write, page, openNote } = useWorkspace()
  const [title, setTitle] = useState(draft.title ?? '')
  const [body, setBody] = useState(draft.body ?? '')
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
    onDraft({ ...draft, title, body, tags: tags.split(',').map((t) => t.trim()), links })
  }, [title, body, tags, links])
  const old = data.notes.find((n) => n.id === draft.id)
  const options = data.notes.filter((n) => n.id !== draft.id).sort(byDate)
  const match = body.slice(0, cursor).match(/\[\[([^\[\]\n]*)$/)
  const choices = match
    ? options.filter((n) => normalize(n.title).includes(normalize(match[1]))).slice(0, 5)
    : []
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
    const note: Note = {
      ...draft,
      id: draft.id ?? uid(),
      title: label,
      body: body.trim(),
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
    write((d) => ({ ...d, notes: rename(d.notes, old, note) }))
    onFinish(true)
    if (page === 'notes') openNote(note.id)
  }
  return (
    <form
      className="note-form stack"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault()
          save()
        }
      }}
    >
      <h2>{draft.id ? 'Edit note' : 'New note'}</h2>
      <input
        className="note-title-input"
        autoFocus
        value={title}
        placeholder="Give this idea a title"
        aria-label="Note title"
        onChange={(e) => setTitle(e.target.value)}
      />
      {draft.source && (
        <div className="source-quote">
          {draft.source.quote ||
            (data.books.find((b) => b.id === draft.source?.bookId)?.title ?? 'Source') +
              ' · ' +
              draft.source.page}
        </div>
      )}
      <div className="composer">
        <div className="between">
          <label htmlFor="note-text">Note</label>
          <button type="button" className="inline-action" onClick={() => setPreview(!preview)}>
            {preview ? 'Write' : 'Preview'}
          </button>
        </div>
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
        {options
          .filter((n) => links.includes(n.id))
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
          {options
            .filter((n) => !links.includes(n.id) && normalize(n.title).includes(normalize(query)))
            .slice(0, 8)
            .map((n) => (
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

export function NoteDetail({ n }: { n: Note }) {
  const { data, edit, openNote, card, write, show, go, review, toast } = useWorkspace()
  const forward = related(n, data.notes)
  const back = data.notes.filter((m) => related(m, [n]).length)
  const recommended = useMemo(() => suggestions(n, data.notes), [n, data.notes])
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
        '” and its map links will be removed. Your cards and books will stay.' +
        (data.flow?.noteId === n.id && data.flow.step < 4
          ? ' This also ends the open Flow session and removes its response.'
          : ''),
      label: 'Delete note',
      action: () => {
        write((d) => removeNote(d, n.id))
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
            onClick={() => go('notes')}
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
        {forward.map((m) => (
          <div className="row" key={m.id}>
            <button className="related-line grow" onClick={() => openNote(m.id)}>
              <Link2 size={15} />
              {m.title}
            </button>
            {n.links.includes(m.id) && (
              <button
                className="icon-btn"
                title="Unlink"
                aria-label={'Unlink ' + m.title}
                onClick={() => update({ links: n.links.filter((k) => k !== m.id) })}
              >
                <Unlink size={14} />
              </button>
            )}
          </div>
        ))}
        <h3>Backlinks · {back.length}</h3>
        {back.map((m) => (
          <button className="related-line" key={m.id} onClick={() => openNote(m.id)}>
            <ArrowUpRight size={15} />
            {m.title}
          </button>
        ))}
        {recommended.length > 0 && (
          <>
            <h3 className="row">
              <Lightbulb size={16} />
              Possible connections
            </h3>
            {recommended.map(({ n: m, shared }) => (
              <div className="between" key={m.id}>
                <button className="related-line" onClick={() => openNote(m.id)}>
                  {m.title}
                </button>
                <span className="muted truncate">{shared.slice(0, 2).join(', ') || 'Same topic'}</span>
                <button
                  title="Connect"
                  className="btn small-btn"
                  onClick={() => {
                    update({ links: [...n.links, m.id] })
                    toast('Connection added')
                  }}
                >
                  <Plus size={14} />
                  Link
                </button>
              </div>
            ))}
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
            {cards.map((c) => (
              <button key={c.id} className="related-line" onClick={() => card(c)}>
                <Layers size={16} />
                {c.front}
              </button>
            ))}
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
  const counts = useMemo(() => {
    const titles = new Map(data.notes.map((n) => [normalize(n.title), n.id]))
    const ids = new Set(titles.values())
    return new Map(
      data.notes.map((n) => [
        n.id,
        new Set(
          [...n.links, ...[...n.body.matchAll(wiki)].map((m) => titles.get(normalize(m[1])))].filter(
            (k) => k && ids.has(k) && k !== n.id,
          ),
        ).size,
      ]),
    )
  }, [data.notes])
  const list = useMemo(
    () =>
      data.notes
        .filter(
          (n) =>
            (!tag || n.tags.includes(tag)) &&
            normalize(n.title + ' ' + n.body + ' ' + n.tags.join(' ')).includes(normalize(query)),
        )
        .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byDate(a, b)),
    [data.notes, tag, query],
  )
  const focus = data.notes.find((n) => n.id === id)
  useEffect(() => {
    if (focus && !list.includes(focus)) {
      setFilter('')
      setQuery('')
    }
  }, [id])
  const current = focus && list.includes(focus) ? focus : list[0]
  const [shown, setShown] = useState(100)
  useEffect(() => setShown(100), [tag, query])
  const count = Math.max(shown, current ? list.indexOf(current) + 1 : 0)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!active || editable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '/') {
        e.preventDefault()
        document.querySelector<HTMLInputElement>('#notes-query')?.focus()
      }
      if (!current) return
      if (e.key === 'j' || e.key === 'k') {
        e.preventDefault()
        const next =
          list[Math.min(list.length - 1, Math.max(0, list.indexOf(current) + (e.key === 'j' ? 1 : -1)))]
        if (next) openNote(next.id)
      } else if (e.key === 'e') {
        e.preventDefault()
        edit(current)
      } else if (e.key === 'c') {
        e.preventDefault()
        card(noteCard(current))
      } else if (e.key === 'Escape' && id) go('notes')
    }
    window.addEventListener('keydown', key)

    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    document.querySelector('.notes-list [aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [id])
  return (
    <div className={'notebook ' + (focus ? 'note-open' : '')}>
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
                openNote(list[0].id)
                e.currentTarget.blur()
              }
              if (e.key === 'Escape') {
                setQuery('')
                e.currentTarget.blur()
              }
            }}
            placeholder="Search notes"
            aria-label="Search notes"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {tag && (
          <button className="inline-action" onClick={() => go('notes')}>
            <X size={15} />
            Clear topic
          </button>
        )}
        <div className="notes-list">
          {list.slice(0, count).map((n) => (
            <button
              key={n.id}
              aria-current={current === n ? 'page' : undefined}
              onClick={() => openNote(n.id)}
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
                  {counts.get(n.id)}
                </span>
              </span>
            </button>
          ))}
          {list.length > count && (
            <button className="inline-action" onClick={() => setShown(count + 100)}>
              Load more notes · {list.length - count} left
            </button>
          )}
          {!list.length && (
            <p className="empty-state">
              {data.notes.length ? 'No matching notes' : 'Create your first idea above.'}
            </p>
          )}
        </div>
      </section>
      {current ? (
        <NoteDetail key={current.id} n={current} />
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
