import { BookOpenCheck, ChevronRight, Download, NotebookText, PenLine, Pin, Trash2 } from 'lucide-react'
import type { Book } from '../types'
import { BookCover } from '../Desk'
import { useWorkspace } from '../context'
import { download } from '../utils'
import { progress, readingStatus, shelfKey, shelfNames } from './shelves'

export function BookTile({
  book: b,
  onFocus,
  read,
  recall,
  pin,
  remove,
  switchShelf,
}: {
  book: Book
  onFocus: () => void
  read: () => void
  recall?: () => void
  pin: () => void
  remove: () => void
  switchShelf: (value: string) => void
}) {
  const { show, store, toast } = useWorkspace()
  const labels = shelfNames(b.shelves)
  const status = readingStatus(b)
  const unit = b.format === 'pdf' ? 'page' : 'section'
  return (
    <article className="panel library-book" onFocusCapture={onFocus}>
      <button className="library-open" id={'book-' + b.id} onClick={read}>
        <BookCover book={b} />
        <span className="grow stack">
          <span className="eyebrow">
            {b.format} · {b.pages} {unit}
            {b.pages !== 1 && 's'}
          </span>
          <strong title={b.title}>{b.title}</strong>
          <span className="muted" title={b.author}>
            {b.author}
          </span>
          <span className="read-progress">
            <span style={{ width: progress(b) + '%' }} />
          </span>
          <span className="muted read-caption">
            {b.finished ? (
              <>
                <BookOpenCheck size={15} /> Finished
              </>
            ) : status === 'Unopened' ? (
              'Unopened'
            ) : (
              progress(b) + '% read'
            )}
          </span>
        </span>
      </button>
      {!b.finished && (
        <button
          className="icon-btn library-pin"
          title={b.pinned ? 'Unpin from Desk (P)' : 'Keep on Desk (P)'}
          aria-label={(b.pinned ? 'Unpin from Desk ' : 'Pin to Desk ') + b.title}
          aria-pressed={!!b.pinned}
          onClick={pin}
        >
          <Pin size={15} fill={b.pinned ? 'currentColor' : 'none'} />
        </button>
      )}
      {!!b.shelves?.length && (
        <div className="row wrap book-shelves">
          {labels.slice(0, 2).map((s) => (
            <button className="truncate" key={s} title={s} onClick={() => switchShelf(shelfKey(s))}>
              {s}
            </button>
          ))}
          {labels.length > 2 && (
            <button onClick={() => show({ kind: 'bookDetails', id: b.id })}>+{labels.length - 2}</button>
          )}
        </div>
      )}
      <div className="between library-actions">
        <div className="row library-reading">
          <button className="inline-action" onClick={read}>
            {b.finished ? 'Open book' : status === 'Reading' ? 'Continue' : 'Start reading'}{' '}
            <ChevronRight size={15} />
          </button>
          {recall && (
            <button
              className="inline-action library-recall"
              onClick={recall}
              aria-label={'Recall ' + b.title}
              aria-keyshortcuts="Q"
              title="Recall this book (Q)"
            >
              Recall <kbd>Q</kbd>
            </button>
          )}
        </div>
        <span className="row">
          <button
            className="icon-btn"
            title="Open reference note (B)"
            aria-label={'Open reference note for ' + b.title}
            aria-keyshortcuts="B"
            onClick={() => show({ kind: 'bookNotebook', id: b.id })}
          >
            <NotebookText size={16} />
          </button>
          <button
            className="icon-btn"
            aria-label={'Edit ' + b.title}
            title="Edit details and shelves (E)"
            onClick={() => show({ kind: 'bookDetails', id: b.id })}
          >
            <PenLine size={16} />
          </button>
          <button
            className="icon-btn"
            aria-label={'Download ' + b.title}
            title="Download book"
            onClick={async () => {
              try {
                download(await store.getBlob(b.id), b.title + '.' + b.format)
              } catch {
                toast('Unable to download this book.')
              }
            }}
          >
            <Download size={16} />
          </button>
          <button
            className="icon-btn"
            aria-label={'Remove ' + b.title}
            title="Remove book"
            onClick={remove}
          >
            <Trash2 size={16} />
          </button>
        </span>
      </div>
    </article>
  )
}
