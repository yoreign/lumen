import { useEffect, useRef, useState } from 'react'
import { FileText, GalleryVerticalEnd, Highlighter, NotebookPen, Plus, Search, Trash2, X } from 'lucide-react'
import type { Highlight, Note, ReaderProps, Source } from '../types'
import type { ReadingDocument, Section } from './document'
import { colors, findText } from './text'
import { BookmarkList, type Bookmark } from './Bookmarks'

export type Panel = 'contents' | 'search' | 'notebook' | 'bookmarks'

type PanelProps = Pick<ReaderProps, 'book' | 'onNote' | 'onCard' | 'openNote' | 'onDeleteHighlight' | 'onBookmarks'> & {
  panel: Panel
  current?: Bookmark
  toggleBookmark: () => void
  jump: (place:Bookmark) => void
  switchPanel: (name:Panel) => void
  doc: ReadingDocument
  marks: Highlight[]
  related: Note[]
  page: number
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
    doc.outline().then(list => { if (!disposed) setSections(list) }, () => { if (!disposed) setSections([]) })
    return () => { disposed = true }
  }, [doc])
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [sections])
  if (!sections) return <p className="reader-empty">Loading contents…</p>
  const current = sections.findLastIndex(item => item.page <= page)
  const step = doc.pages > 250 ? Math.ceil(doc.pages / 100) : 1
  const items = sections.length ? sections : Array.from({ length: Math.ceil(doc.pages / step) }, (_, i) =>
    ({ page: i * step + 1, title: step === 1 ? 'Page ' + (i + 1) : 'Pages ' + (i * step + 1) + '–' + Math.min(doc.pages, (i + 1) * step) }))
  return <div className="reader-chapters">
    <div className="reader-book-info">
      {book.cover && <img src={book.cover} alt="" />}
      <div><strong>{book.title}</strong><span>{book.author}</span></div>
    </div>
    {items.map((entry, i) => {
      const selected = i === (sections.length ? current : Math.floor((page - 1) / step))
      return <button key={i} ref={selected ? active : undefined} aria-current={selected ? 'page' : undefined}
        onClick={() => onVisit(entry.page)}>
        <span>{entry.title}</span>
        {sections.length > 0 && <small>{entry.page}</small>}
      </button>
    })}
  </div>
}

function Find({ doc, onVisit, query, onQuery, book }: PanelProps) {
  const [items, setItems] = useState<{page:number; snippet:string; quote:string}[]>([])
  const [busy, setBusy] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  useEffect(() => {
    let disposed = false
    setItems([])
    setBusy(!!query.trim())
    setUnreadable(false)
    if (!query.trim()) return
    const timer = window.setTimeout(async () => {
      const matches = []
      for (let page = 1; page <= doc.pages && matches.length < 100; page++) {
        if (disposed) return
        const text = await doc.text(page).catch(() => {
          if (!disposed) setUnreadable(true)
          return ''
        })
        const sample = text.replace(/\s+/g, ' ')
        const result = findText(sample, query, 1)[0]
        if (result) {
          const left = Math.max(0, result.start - 44)
          const right = Math.min(sample.length, result.end + 75)
          const snippet = (left ? '…' : '') + sample.slice(left, right) + (right < sample.length ? '…' : '')
          matches.push({ page, snippet, quote: sample.slice(result.start, result.end) })
        }
        if (page % 8 === 0 || page === 1) {
          if (!disposed) setItems([...matches])
          // Yield to input between batches of EPUB chapters.
          await new Promise(resolve => window.setTimeout(resolve, 0))
        }
      }
      if (!disposed) {
        setItems(matches)
        setBusy(false)
      }
    }, 220)
    return () => { disposed = true; clearTimeout(timer) }
  }, [doc, query])
  function visit(item: typeof items[number]) {
    onVisit(item.page, { bookId: book.id, page: item.page, quote: item.quote })
  }
  const pageLabel = book.format === 'pdf' ? 'page' : 'section'
  return <div className="reader-find">
    <label className="reader-search">
      <Search size={16} />
      <input aria-label="Find in book" autoFocus type="search" placeholder="Find in book" maxLength={160}
        value={query} onChange={e => onQuery(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && items[0]) visit(items[0]) }} />
    </label>
    <small role="status">{!query.trim() ? 'Search the text of this book.' : busy ? 'Searching…' :
      items.length ? items.length + (items.length === 100 ? '+' : '') + ' matching ' + pageLabel + (items.length !== 1 ? 's' : '') : 'No matches found.'}</small>
    {unreadable && <small>Some {pageLabel}s could not be searched.</small>}
    {items.map(item => <button key={item.page} onClick={() => visit(item)}>
      <small>{pageLabel} {item.page}</small>{item.snippet}
    </button>)}
  </div>
}

function Notebook({ book, related, marks, onVisit, onNote, onCard, openNote, onDeleteHighlight, page }: PanelProps) {
  const label = book.format === 'pdf' ? 'Page' : 'Section'
  const [pending, setPending] = useState('')
  const notes = [...related].sort((a, b) => (a.source?.page !== page ? 1 : 0) - (b.source?.page !== page ? 1 : 0) || b.updated - a.updated)
  return <div className="reader-notebook">
    <button className="btn reader-create-note" onClick={() => onNote({ bookId: book.id, page, quote: '' })}>
      <Plus size={16} /> New note
    </button>
    <h4><Highlighter size={15} /> Highlights <span>{marks.length}</span></h4>
    {!marks.length && <p className="reader-empty">Select text to highlight a passage, write a note or make a card.</p>}
    {[...marks].sort((a, b) => a.page - b.page || (a.start || 0) - (b.start || 0)).map(mark => {
      const source = { bookId: book.id, page: mark.page, quote: mark.quote, start: mark.start, end: mark.end, highlightId: mark.id }
      return <div key={mark.id} className="reader-quote" data-highlight={colors.find(c => c === mark.color) || 'yellow'}>
        <button className="reader-passage" onClick={() => onVisit(mark.page, source)}>
          <small>{label} {mark.page}</small><span>{mark.quote}</span>
        </button>
        <div className="reader-quote-options">
          {pending === mark.id ? <>
            <button onClick={() => { onDeleteHighlight(mark.id); setPending('') }}>Remove highlight</button>
            <button onClick={() => setPending('')}>Cancel</button>
          </> : <>
            <button onClick={() => onNote(source)}><NotebookPen size={14} /> Note</button>
            <button onClick={() => onCard(source)}><GalleryVerticalEnd size={14} /> Card</button>
            <button aria-label="Delete highlight" title="Delete highlight" onClick={() => setPending(mark.id)}><Trash2 size={14} /></button>
          </>}
        </div>
      </div>
    })}
    <h4><FileText size={15} /> Linked notes <span>{notes.length}</span></h4>
    {!notes.length && <p className="reader-empty">Notes you write here will link back to this book.</p>}
    {notes.map(note => <button className="reader-linked" key={note.id} onClick={() => openNote(note.id)}>
      <small>{label} {note.source?.page}</small>
      <strong>{note.title || 'Untitled note'}</strong>
      {note.source?.quote && <span>{note.source.quote}</span>}
    </button>)}
  </div>
}

export default function ReaderPanel(props: PanelProps) {
  const title = props.panel === 'search' ? 'Find in book' : props.panel === 'contents' ? 'Contents' : props.panel === 'bookmarks' ? 'Bookmarks' : 'Notebook'
  return <aside className="reader-panel" aria-label={title}>
    <header><h3>{title}</h3><button className="icon-btn" aria-label="Close panel" onClick={props.onClose}><X size={17} /></button></header>
    {(props.panel === 'contents' || props.panel === 'bookmarks') && <div className="reader-navigation">
      <button aria-pressed={props.panel === 'contents'} onClick={()=>props.switchPanel('contents')}>Sections</button>
      <button aria-pressed={props.panel === 'bookmarks'} onClick={()=>props.switchPanel('bookmarks')}>
        Bookmarks ({props.book.bookmarks?.length || 0})
      </button>
    </div>}
    {props.panel === 'bookmarks' ? <BookmarkList {...props} toggle={props.toggleBookmark} /> : props.panel === 'search' ? <Find {...props} /> : props.panel === 'contents' ? <Contents {...props} /> : <Notebook {...props} />}
  </aside>
}
