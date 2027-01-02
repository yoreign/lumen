import { ArrowUpRight, BookOpen } from 'lucide-react'
import { passagePlace } from '../passages'
import { useWorkspace } from '../context'
import type { Source } from '../types'
import { MarkSample } from './MarkEditor'
import type { EntryMark } from './entryMark'
import './citation.css'

export function Citation({
  source,
  mark,
  scrollable,
}: {
  source: Source
  mark?: EntryMark
  scrollable?: boolean
}) {
  const { data, openSource } = useWorkspace()
  const book = data.books.find((b) => b.id === source.bookId)
  const location = passagePlace(source, book?.format)
  return (
    <div className="source-quote">
      {!!source.quote.trim() && (
        <p dir="auto" tabIndex={scrollable ? 0 : undefined}>
          <MarkSample quote={source.quote} mark={mark} />
        </p>
      )}
      {book ? (
        <button className="inline-action" type="button" onClick={() => openSource(source)}>
          <BookOpen size={15} aria-hidden />
          <span className="truncate" dir="auto">
            {book.title}
          </span>
          <span className="citation-location"> · {location}</span>
          <ArrowUpRight size={14} aria-hidden />
        </button>
      ) : (
        <span className="muted">Source removed · Location {source.page}</span>
      )}
    </div>
  )
}
