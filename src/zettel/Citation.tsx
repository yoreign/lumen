import { ArrowUpRight, BookOpen } from 'lucide-react'
import { passagePlace } from '../passages'
import { useWorkspace } from '../context'
import type { Source } from '../types'
import { MarkSample } from './MarkEditor'
import type { EntryMark } from './entryMark'
import './citation.css'

export function Citation({ source, mark }: { source: Source; mark?: EntryMark }) {
  const { data, openSource } = useWorkspace()
  const book = data.books.find((b) => b.id === source.bookId)
  const location = passagePlace(source, book?.format)
  return (
    <div className="source-quote">
      {!!source.quote.trim() && (
        <p dir="auto">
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
