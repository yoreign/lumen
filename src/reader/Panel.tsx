import { useEffect, useRef, useState } from 'react'
import { FileText, GalleryVerticalEnd, Highlighter, Moon, NotebookPen, Trash2, X } from 'lucide-react'
import { useWorkspace } from '../context'
import type { Highlight, Note, ReaderProps, Source } from '../types'
import type { ReadingDocument, Section } from './document'
import { colors } from './text'
import Find, { type useBookSearch } from './Find'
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
      <h3>
        <Highlighter size={15} /> Highlights <span>{marks.length}</span>
      </h3>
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
      <h3>
        <FileText size={15} /> Linked notes <span>{notes.length}</span>
      </h3>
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
        <h2>{title}</h2>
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
