import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  FileText,
  GalleryVerticalEnd,
  Highlighter,
  Moon,
  NotebookPen,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useWorkspace } from '../context'
import type { Highlight, Note, ReaderProps, Source } from '../types'
import type { ReadingDocument, Section } from './document'
import { colors, findText } from './text'
import { BookmarkList, type Bookmark } from './Bookmarks'
import { MarginNote } from './MarginNote'

export type Panel = 'contents' | 'search' | 'notebook' | 'bookmarks'

type PanelProps = Pick<
  ReaderProps,
  'book' | 'onNote' | 'onCard' | 'onStudy' | 'openNote' | 'onDeleteHighlight' | 'onBookmarks'
> & {
  panel: Panel
  marginRequest?: { source?: Source }
  onMarginHandled: () => void
  current?: Bookmark
  toggleBookmark: () => void
  jump: (place: Bookmark) => void
  switchPanel: (name: Panel) => void
  doc: ReadingDocument
  marks: Highlight[]
  related: Note[]
  page: number
  pageSource: () => Source
  query: string
  onQuery: (query: string) => void
  onVisit: (page: number, focus?: Source) => void
  onClose: () => void
}

function Contents({ doc, page, onVisit, book }: PanelProps) {
  const [sections, setSections] = useState<Section[]>()
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let disposed = false
    doc.outline().then(
      (list) => {
        if (!disposed) setSections(list)
      },
      () => {
        if (!disposed) setSections([])
      },
    )
    return () => {
      disposed = true
    }
  }, [doc])
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [sections])
  if (!sections) return <p className="reader-empty">Loading contents…</p>
  const current = sections.findLastIndex((item) => item.page <= page)
  const step = doc.pages > 250 ? Math.ceil(doc.pages / 100) : 1
  const items = sections.length
    ? sections
    : Array.from({ length: Math.ceil(doc.pages / step) }, (_, i) => ({
        page: i * step + 1,
        title:
          step === 1
            ? 'Page ' + (i + 1)
            : 'Pages ' + (i * step + 1) + '–' + Math.min(doc.pages, (i + 1) * step),
      }))
  return (
    <div className="reader-chapters">
      <div className="reader-book-info">
        {book.cover && <img src={book.cover} alt="" />}
        <div>
          <strong>{book.title}</strong>
          <span>{book.author}</span>
        </div>
      </div>
      {items.map((entry, i) => {
        const selected = i === (sections.length ? current : Math.floor((page - 1) / step))
        return (
          <button
            key={i}
            ref={selected ? active : undefined}
            aria-current={selected ? 'page' : undefined}
            onClick={() => onVisit(entry.page)}
          >
            <span>{entry.title}</span>
            {sections.length > 0 && <small>{entry.page}</small>}
          </button>
        )
      })}
    </div>
  )
}

type Result = { source: Source; before: string; after: string }
const excerpt = (s: string) => s.replace(/\s+/g, ' ').replace(/([.!?])([A-Z])/g, '$1 $2')

function Find({ doc, onVisit, query, onQuery, book }: PanelProps) {
  const [items, setItems] = useState<Result[]>([])
  const [selected, setSelected] = useState(-1)
  const [busy, setBusy] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const choice = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let disposed = false
    setItems([])
    setSelected(-1)
    setBusy(!!query.trim())
    setUnreadable(false)
    if (!query.trim()) return
    const timer = window.setTimeout(async () => {
      const matches: Result[] = []
      for (let page = 1; page <= doc.pages && matches.length < 100; page++) {
        if (disposed) return
        const text = await doc.text(page).catch(() => {
          if (!disposed) setUnreadable(true)
          return ''
        })
        if (disposed) return
        // Both renderers return the same raw UTF-16 text as a DOM Range. Keep
        // offsets before condensing whitespace to distinguish repeated hits.
        for (const { start, end } of findText(text, query, 100 - matches.length)) {
          const left = Math.max(0, start - 46)
          const right = Math.min(text.length, end + 72)
          matches.push({
            source: { bookId: book.id, page, quote: excerpt(text.slice(start, end)), start, end },
            before: (left ? '…' : '') + excerpt(text.slice(left, start)),
            after: excerpt(text.slice(end, right)) + (right < text.length ? '…' : ''),
          })
        }
        if (page % 8 === 0 || page === 1) {
          setItems([...matches])
          // Yield to input between batches of EPUB chapters.
          await new Promise((resolve) => window.setTimeout(resolve, 0))
        }
      }
      if (!disposed) {
        setItems(matches)
        setBusy(false)
      }
    }, 220)
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [doc, query, book.id])
  useEffect(() => {
    choice.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  function visit(next: number) {
    if (!items.length) return
    const index = (next + items.length) % items.length
    const { source } = items[index]
    setSelected(index)
    onVisit(source.page, source)
  }
  const label = book.format === 'pdf' ? 'Page' : 'Section'
  return (
    <div className="reader-find">
      <div className="reader-find-controls">
        <label className="reader-search">
          <Search size={16} />
          <input
            aria-label="Find in book"
            autoFocus
            type="search"
            placeholder="Find in book"
            maxLength={160}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault()
                const backward = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)
                visit(backward ? Math.max(0, selected) - 1 : selected + 1)
              }
            }}
          />
        </label>
        <div className="reader-find-status">
          <small role="status">
            {!query.trim()
              ? 'Search the text of this book.'
              : busy
                ? 'Searching…'
                : items.length
                  ? (selected >= 0 ? selected + 1 + ' of ' : '') +
                    items.length +
                    (items.length === 100 ? '+' : '') +
                    (items.length === 1 ? ' match' : ' matches')
                  : 'No matches found.'}
          </small>
          {!!items.length && (
            <>
              <button
                className="icon-btn"
                onClick={() => visit(Math.max(0, selected) - 1)}
                aria-label="Previous match"
                title="Previous match (Shift+Enter)"
              >
                <ChevronUp size={16} />
              </button>
              <button
                className="icon-btn"
                onClick={() => visit(selected + 1)}
                aria-label="Next match"
                title="Next match (Enter)"
              >
                <ChevronDown size={16} />
              </button>
            </>
          )}
        </div>
        {unreadable && <small>Some {label.toLowerCase()}s could not be searched.</small>}
      </div>
      {items.map((item, index) => (
        <button
          key={index}
          onClick={() => visit(index)}
          aria-current={selected === index ? 'location' : undefined}
          ref={selected === index ? choice : undefined}
        >
          <small>
            {label} {item.source.page}
          </small>
          <span>
            {item.before}
            <mark>{item.source.quote}</mark>
            {item.after}
          </span>
        </button>
      ))}
    </div>
  )
}

function Notebook({
  book,
  related,
  marks,
  onVisit,
  onNote,
  onCard,
  onStudy,
  marginRequest,
  onMarginHandled,
  openNote,
  onDeleteHighlight,
  page,
  pageSource,
}: PanelProps) {
  const label = book.format === 'pdf' ? 'Page' : 'Section'
  const [pending, setPending] = useState('')
  const notes = [...related].sort(
    (a, b) =>
      (a.source?.page !== page ? 1 : 0) - (b.source?.page !== page ? 1 : 0) || b.updated - a.updated,
  )
  return (
    <div className="reader-notebook">
      <MarginNote
        book={book}
        page={page}
        pageSource={pageSource}
        visit={onVisit}
        request={marginRequest}
        onHandled={onMarginHandled}
      />
      <h4>
        <Highlighter size={15} /> Highlights <span>{marks.length}</span>
      </h4>
      {!marks.length && (
        <p className="reader-empty">Select text to highlight a passage, write a note or make a card.</p>
      )}
      {[...marks]
        .sort((a, b) => a.page - b.page || (a.start || 0) - (b.start || 0))
        .map((mark) => {
          const source = {
            bookId: book.id,
            page: mark.page,
            quote: mark.quote,
            start: mark.start,
            end: mark.end,
            highlightId: mark.id,
          }
          return (
            <div
              key={mark.id}
              className="reader-quote"
              data-highlight={colors.find((c) => c === mark.color) || 'yellow'}
            >
              <button className="reader-passage" onClick={() => onVisit(mark.page, source)}>
                <small>
                  {label} {mark.page}
                </small>
                <span>{mark.quote}</span>
              </button>
              <div className="reader-quote-options">
                {pending === mark.id ? (
                  <>
                    <button
                      onClick={() => {
                        onDeleteHighlight(mark.id)
                        setPending('')
                      }}
                    >
                      Remove highlight
                    </button>
                    <button onClick={() => setPending('')}>Cancel</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => onNote(source)}>
                      <NotebookPen size={14} /> Note
                    </button>
                    <button onClick={() => onCard(source)}>
                      <GalleryVerticalEnd size={14} /> Card
                    </button>
                    <button
                      aria-label="Study in Flow"
                      title="Study in Flow"
                      onClick={() => onStudy(source)}
                    >
                      <Moon size={14} /> Flow
                    </button>
                    <button
                      aria-label="Delete highlight"
                      title="Delete highlight"
                      onClick={() => setPending(mark.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </div>
            </div>
          )
        })}
      <h4>
        <FileText size={15} /> Linked notes <span>{notes.length}</span>
      </h4>
      {!notes.length && (
        <p className="reader-empty">Notes you write here will link back to this book.</p>
      )}
      {notes.map((note) => (
        <button className="reader-linked" key={note.id} onClick={() => openNote(note.id)}>
          <small>
            {label} {note.source?.page}
          </small>
          <strong>{note.title || 'Untitled note'}</strong>
          {note.source?.quote ? (
            <span>{note.source.quote}</span>
          ) : (
            note.body && note.title !== note.body && <span>{note.body}</span>
          )}
        </button>
      ))}
    </div>
  )
}

export default function ReaderPanel(props: PanelProps) {
  const { show } = useWorkspace()
  const title =
    props.panel === 'search'
      ? 'Find in book'
      : props.panel === 'contents'
        ? 'Contents'
        : props.panel === 'bookmarks'
          ? 'Bookmarks'
          : 'Notebook'
  return (
    <aside className="reader-panel" aria-label={title}>
      <header>
        <h3>{title}</h3>
        {props.panel === 'notebook' && (
          <button
            className="inline-action"
            style={{ marginLeft: 'auto', marginRight: 10, fontSize: 12 }}
            aria-label={'Book notebook for ' + props.book.title}
            onClick={() => show({ kind: 'bookNotebook', id: props.book.id })}
          >
            Full notebook
          </button>
        )}
        <button className="icon-btn" aria-label="Close panel" onClick={props.onClose}>
          <X size={17} />
        </button>
      </header>
      {(props.panel === 'contents' || props.panel === 'bookmarks') && (
        <div className="reader-navigation">
          <button
            aria-pressed={props.panel === 'contents'}
            onClick={() => props.switchPanel('contents')}
          >
            Sections
          </button>
          <button
            aria-pressed={props.panel === 'bookmarks'}
            onClick={() => props.switchPanel('bookmarks')}
          >
            Bookmarks ({props.book.bookmarks?.length || 0})
          </button>
        </div>
      )}
      {props.panel === 'bookmarks' ? (
        <BookmarkList {...props} toggle={props.toggleBookmark} />
      ) : props.panel === 'search' ? (
        <Find {...props} />
      ) : props.panel === 'contents' ? (
        <Contents {...props} />
      ) : (
        <Notebook {...props} />
      )}
    </aside>
  )
}
