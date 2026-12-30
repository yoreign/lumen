import { useMemo } from 'react'
import { NotebookPen } from 'lucide-react'
import { useWorkspace } from '../context'
import { hasOpenEdit } from '../drafts'
import type { Extraction } from './passages'
import './extract.css'

export function ExtractionSummary({
  origin,
  title,
  move,
  setMove,
  keepSource,
  setKeepSource,
}: {
  origin: Extraction
  title: string
  move: boolean
  setMove: (value: boolean) => void
  keepSource: boolean
  setKeepSource: (value: boolean) => void
}) {
  const { parent, passage } = origin
  const { data } = useWorkspace()
  const book = data.books.find((b) => b.id === parent.source?.bookId)
  const locked = useMemo(() => hasOpenEdit(parent.id), [parent.id])
  const span = passage.span
  return (
    <div className="extraction-summary stack">
      <div className="row">
        <NotebookPen size={16} />
        <span className="truncate">
          {parent.role === 'reference' ? 'From ' : 'Linked to '}
          <b>{parent.title}</b>
        </span>
      </div>
      <details open={origin.developing || undefined}>
        <summary>
          {origin.developing
            ? parent.role === 'fleeting'
              ? 'Your fleeting thought'
              : 'Your reference entry'
            : 'Original passage'}
        </summary>
        <p>{passage.text}</p>
        {origin.developing && parent.source?.quote && parent.source.quote !== passage.text && (
          <blockquote className="source-quote">
            <small>From the book</small>
            {parent.source.quote}
          </blockquote>
        )}
      </details>
      {parent.source && parent.role !== 'reference' && (
        <label>
          <input
            type="checkbox"
            checked={keepSource}
            onChange={(e) => setKeepSource(e.target.checked)}
          />{' '}
          <span className="truncate">
            Keep book citation{' '}
            <small>
              ·{' '}
              {book
                ? book.title + (book.format === 'pdf' ? ' · p. ' : ' · § ') + parent.source.page
                : 'Source removed'}
            </small>
          </span>
        </label>
      )}
      {origin.developing ? (
        <small>The original stays intact. Write one idea you want to keep.</small>
      ) : span && !locked ? (
        <label>
          <input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} /> Replace
          the original passage with a link
        </label>
      ) : (
        <small>
          {locked
            ? 'The original has an unfinished edit. This creates a separate linked note.'
            : 'The original stays intact. Only complete, unambiguous passages can be replaced.'}
        </small>
      )}
      {span && move && (
        <div className="replacement-preview">
          <strong>After saving</strong>
          <p>
            {span.start > 64 && '…'}
            {parent.body.slice(Math.max(0, span.start - 64), span.start)}
            <mark>[[{title.trim() || 'New title'}]]</mark>
            {parent.body.slice(span.end, span.end + 64)}
            {span.end + 64 < parent.body.length && '…'}
          </p>
          <small>
            Use the original note’s history to recover its previous text. Resuming a draft keeps the
            original intact.
          </small>
        </div>
      )}
    </div>
  )
}
