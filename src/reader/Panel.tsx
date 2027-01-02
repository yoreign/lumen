import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { assetUrl } from '../edition'
import { FileText, Highlighter, Moon, NotebookPen, X } from 'lucide-react'
import { useWorkspace } from '../context'
import { topicLine } from '../zettel/topics'
import { bookEntries } from './bookLog'
import type { Highlight, Note, ReaderProps, Source } from '../types'
import type { ReadingDocument, Section } from './document'
import { onPage, passagePlace } from '../passages'
import { markColor } from '../marks'
import Find, { type useBookSearch } from './Find'
import { BookmarkList, type Bookmark } from './Bookmarks'
import { MarginNote } from './MarginNote'
import { NotebookActions, NoteRoleBadge, rowKey, rowShortcut, snippet } from './NotebookActions'

export type Panel = 'contents' | 'search' | 'notebook' | 'bookmarks'

type PanelProps = Pick<
  ReaderProps,
  'book' | 'onStudy' | 'openNote' | 'onDeleteHighlight' | 'onBookmarks'
> & {
  panel: Panel
  readingArea: RefObject<HTMLElement | null>
  marginRequest?: { source?: Source }
  onMarginHandled: () => void
  previewMark: (mark?: Highlight) => void
  current?: Bookmark
  toggleBookmark: () => void
  jump: (place: Bookmark) => void
  switchPanel: (name: Panel) => void
  doc: ReadingDocument
  marks: Highlight[]
  related: Note[]
  page: number
  pageSource: () => Source
  anchor?: string
  search: ReturnType<typeof useBookSearch>
  onVisit: (page: number, focus?: Source, anchor?: string, point?: Section['point']) => void
  onClose: () => void
}

function Contents({ doc, page, onVisit, book, anchor }: PanelProps) {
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
  const heading = sections.findIndex((item) => item.page === page && (!anchor || item.anchor === anchor))
  const current = heading >= 0 ? heading : sections.findLastIndex((item) => item.page <= page)
  const step = doc.pages > 250 ? Math.ceil(doc.pages / 100) : 1
  const items: Section[] = sections.length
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
        {book.cover && <img src={assetUrl(book.cover)} alt="" />}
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
            onClick={() => onVisit(entry.page, undefined, entry.anchor, entry.point)}
          >
            <span>{entry.title}</span>
            {sections.length > 0 && <small>{entry.page}</small>}
          </button>
        )
      })}
    </div>
  )
}

function moveRow(event: KeyboardEvent<HTMLDivElement>) {
  const key = rowKey(event)
  const step = key === 'j' || key === 'ArrowDown' ? 1 : key === 'k' || key === 'ArrowUp' ? -1 : 0
  if (!step || !(event.target instanceof Element)) return
  const row = event.target.closest('.reader-quote, .reader-note-row')
  if (!row) return
  const entries = [...event.currentTarget.querySelectorAll('.reader-quote, .reader-note-row')]
  const index = entries.indexOf(row)
  if (index < 0) return
  event.preventDefault()
  event.stopPropagation()
  const next = entries[index + step]
  const button =
    next?.querySelector<HTMLButtonElement>('.reader-linked') ??
    next?.querySelector<HTMLButtonElement>('.reader-passage')
  button?.focus()
}

function Notebook({
  book,
  related,
  marks,
  onVisit,
  onStudy,
  readingArea,
  marginRequest,
  onMarginHandled,
  previewMark,
  openNote,
  onDeleteHighlight,
  page,
  pageSource,
}: PanelProps) {
  const label = book.format === 'pdf' ? 'Page' : 'Section'
  const notebook = useRef<HTMLDivElement>(null)
  const { edit } = useWorkspace()
  const [comment, setComment] = useState<{ source: Source }>()
  const rows = bookEntries(book, { notes: related, highlights: marks, cards: [] }).sort(
    (a, b) => Number(onPage(b.source, page)) - Number(onPage(a.source, page)),
  )
  const entries = rows.filter(
    (row) => row.kind === 'highlight' || (row.kind === 'note' && row.note.role === 'reference'),
  )
  const notes = rows.filter((row) => row.kind === 'note' && row.note.role !== 'reference')
  return (
    <div className="reader-notebook" ref={notebook} onKeyDown={moveRow}>
      <MarginNote
        book={book}
        previewMark={previewMark}
        page={page}
        pageSource={pageSource}
        visit={onVisit}
        request={marginRequest ?? comment}
        onHandled={() => {
          setComment(undefined)
          onMarginHandled()
        }}
        onSaved={(id) => {
          const area = readingArea.current
          if (area && !area.closest('[inert]')) return area.focus({ preventScroll: true })
          // The open drawer makes the page inert. Keep keyboard navigation
          // inside it, on the exact note even if it cites an earlier page.
          const saved = notebook.current?.querySelector(
            `.reader-quote[data-entry-id="${CSS.escape(id)}"]`,
          )
          const target =
            saved?.querySelector<HTMLButtonElement>('.reader-linked') ??
            saved?.querySelector<HTMLButtonElement>('.reader-passage')
          target?.focus()
        }}
      />
      <h3>
        <Highlighter size={15} /> Reference entries <span>{entries.length}</span>
      </h3>
      {!entries.length && (
        <p className="reader-empty">
          Highlight a passage or add a page comment to save it in this book’s reference note.
        </p>
      )}
      {entries.map((row) => {
        if (row.kind !== 'note' && row.kind !== 'highlight') return null
        const { source } = row
        const note = row.kind === 'note' ? row.note : undefined
        const mark = row.kind === 'note' ? row.mark : row
        const hidden = mark && 'hidden' in mark && mark.hidden
        const color = mark && !hidden ? markColor(mark.color) : undefined
        return (
          <div
            key={row.id}
            className="reader-quote"
            onKeyDown={rowShortcut}
            data-highlight={color}
            data-style={color ? mark?.style : undefined}
            data-entry-id={note?.id}
          >
            <button
              className="reader-passage"
              aria-label={source.quote ? undefined : 'Go to ' + label.toLowerCase() + ' ' + source.page}
              title={'Go to ' + label.toLowerCase() + ' ' + source.page}
              onClick={() => onVisit(source.page, source)}
            >
              <small>
                {passagePlace(source, book.format)}
                {source.parts && ' · ' + source.parts.length + ' passages'}
                {color && mark?.style === 'underline' && ' · Underline'}
                {hidden && ' · Color hidden'}
                {note?.flagged && ' · In Inbox'}
              </small>
              {source.quote && <span>{snippet(source.quote)}</span>}
            </button>
            {note && (note.body || note.tags.length > 0) && (
              <button
                className="reader-linked"
                data-note-id={note.id}
                title="Open reference entry"
                onClick={() => openNote(note.id)}
              >
                {note.body && <span>{snippet(note.body)}</span>}
                {note.tags.length > 0 && <small>{topicLine(note.tags)}</small>}
              </button>
            )}
            <div className="reader-quote-options">
              <NotebookActions
                bookTitle={book.title}
                source={source}
                note={note}
                compact
                colorHidden={hidden}
                remove={mark ? () => onDeleteHighlight(mark.id) : undefined}
                comment={() => setComment({ source })}
              >
                <button
                  aria-label="Edit reference entry"
                  title="Edit reference entry (n)"
                  aria-keyshortcuts="N"
                  onClick={() => edit(note ?? { role: 'reference', source })}
                >
                  <NotebookPen size={14} />
                </button>
                {source.quote && (
                  <button
                    aria-label="Study in Flow"
                    title="Study in Flow"
                    onClick={() => onStudy(source)}
                  >
                    <Moon size={14} /> Flow
                  </button>
                )}
              </NotebookActions>
            </div>
          </div>
        )
      })}
      {!!notes.length && (
        <h3>
          <FileText size={15} /> Linked notes <span>{notes.length}</span>
        </h3>
      )}
      {notes.map(
        (row) =>
          row.kind === 'note' && (
            <div className="reader-note-row" key={row.id} onKeyDown={rowShortcut}>
              <button className="reader-linked" data-note-id={row.id} onClick={() => openNote(row.id)}>
                <small>
                  {passagePlace(row.source, book.format)}
                  <NoteRoleBadge note={row.note} />
                </small>
                <strong>{row.title}</strong>
                {row.note.body && row.title !== row.note.body ? (
                  <span>{snippet(row.note.body)}</span>
                ) : (
                  row.source.quote && <span>{snippet(row.source.quote)}</span>
                )}
              </button>
              <NotebookActions bookTitle={book.title} source={row.source} note={row.note} compact />
            </div>
          ),
      )}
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
          : 'Margin'
  return (
    <aside className="reader-panel" aria-label={title}>
      <header>
        <h2>{title}</h2>
        {props.panel === 'notebook' && (
          <button
            className="inline-action"
            style={{ marginLeft: 'auto', marginRight: 10, fontSize: 12 }}
            aria-label="Open reference note"
            onClick={() => show({ kind: 'bookNotebook', id: props.book.id })}
          >
            Open reference note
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
        <Find
          model={props.search}
          onVisit={props.onVisit}
          label={props.book.format === 'pdf' ? 'Page' : 'Section'}
        />
      ) : props.panel === 'contents' ? (
        <Contents {...props} />
      ) : (
        <Notebook {...props} />
      )}
    </aside>
  )
}
