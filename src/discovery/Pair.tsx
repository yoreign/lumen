import { passagePlace } from '../passages'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ArrowLeftRight,
  Link2,
  Waypoints,
  Network,
  Quote,
} from 'lucide-react'
import { color, useWorkspace } from '../context'
import type { Note } from '../types'
import { excerpt, type Suggestion } from './rank'

function Passage({
  note,
  keys,
  caption,
  query,
}: {
  note: Note
  keys: string[]
  caption: string
  query?: string
}) {
  const { openNote, openSource, data } = useWorkspace()
  const { kind, before, match, after, source = note.source } = excerpt(note, keys, query)
  const book = source && data.books.find((b) => b.id === source.bookId)
  return (
    <article className="find-passage stack">
      <div className="eyebrow">
        <span aria-hidden="true" className="dot" style={{ background: color(note.tags[0]) }} />
        {caption}
      </div>
      <h3>
        <button type="button" title="Open main note" onClick={() => openNote(note.id)}>
          {note.title}
          <ArrowUpRight size={17} />
        </button>
      </h3>
      {note.tags.length > 0 && (
        <div className="find-topics row wrap">
          {note.tags.slice(0, 3).map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      )}
      {kind === 'Source passage' && (
        <small className="row">
          <Quote size={15} />
          Source passage
        </small>
      )}
      <p>
        {before || match ? (
          <>
            {before}
            {match && <mark>{match}</mark>}
            {after}
          </>
        ) : (
          <em>No text in this note.</em>
        )}
      </p>
      {source && book && (
        <button type="button" className="inline-action" onClick={() => openSource(source)}>
          <BookOpen size={15} /> {book.title} · {passagePlace(source, book.format, 'short')}
        </button>
      )}
    </article>
  )
}
function Evidence({ start, hit }: { start: Note; hit: Suggestion }) {
  const { openNote } = useWorkspace()
  const { via, shared, mention, n, topic } = hit
  if (!hit.score && !hit.semantic)
    return <p className="muted">No matching text or shared links found. What relationship do you see?</p>
  return (
    <section className="find-clues stack" aria-label="Why this pair?">
      <h3 className="row">
        <Network size={17} /> Why this pair?
      </h3>
      <ul>
        {hit.semantic && (
          <li>
            An on-device English model found similar language in the titles or opening passages. Check
            whether the ideas actually belong together.
          </li>
        )}
        {mention && (
          <li>
            {mention === 'both' ? (
              'Each note mentions the other’s title.'
            ) : (
              <>
                The {mention === 'from' ? 'starting note' : 'other note'} mentions “
                {mention === 'from' ? n.title : start.title}” in its text or source.
              </>
            )}
          </li>
        )}
        {via && (
          <li>
            Both connect to{' '}
            <button className="inline-action" onClick={() => openNote(via.id)}>
              {via.title} <ArrowUpRight size={14} />
            </button>
          </li>
        )}
        {!!shared.length && <li>Both use {shared.map((x) => '“' + x + '”').join(', ')}.</li>}
        {topic && !mention && !via && <li>Both are filed under {topic}.</li>}
      </ul>
    </section>
  )
}

export function Pair({
  start,
  hit,
  from,
  to,
  position,
  query,
  total,
  move,
  reverse,
  link,
  explain,
}: {
  start: Note
  hit: Suggestion
  from: Note
  to: Note
  position: number
  query: string
  total: number
  move: (delta: number) => void
  reverse: () => void
  link: () => void
  explain: () => void
}) {
  const { n, mention, shared } = hit
  return (
    <section className="find-pair panel stack" aria-label="Compare ideas">
      <div className="between">
        <strong aria-live="polite">
          {position + 1} of {total} · {n.title}
        </strong>
        <div className="row">
          <button
            className="icon-btn"
            disabled={position === 0}
            title="Previous pair (K)"
            aria-label="Previous pair"
            onClick={() => move(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            className="icon-btn"
            disabled={position === total - 1}
            title="Next pair (J)"
            aria-label="Next pair"
            onClick={() => move(1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className="find-passages">
        <Passage
          caption="Starting note"
          note={start}
          keys={mention === 'from' || mention === 'both' ? [n.title, ...shared] : shared}
        />
        <Passage
          caption="Other note"
          query={query}
          note={n}
          keys={mention === 'to' || mention === 'both' ? [start.title, ...shared] : shared}
        />
      </div>
      <Evidence start={start} hit={hit} />
      <div className="find-direction row" role="group" aria-label="Link direction">
        <span>{from.title}</span>
        <ArrowRight size={17} />
        <span>{to.title}</span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Reverse link direction"
          title="Reverse link direction (D)"
          onClick={reverse}
        >
          <ArrowLeftRight size={17} />
        </button>
      </div>
      <div className="find-actions row wrap">
        <button type="button" className="btn primary" onClick={link}>
          <Link2 size={17} />
          Link main notes<kbd aria-hidden="true">L</kbd>
        </button>
        <button
          type="button"
          className="btn"
          title="Write a new note that links both ideas"
          onClick={explain}
        >
          <Waypoints size={17} />
          Explain in a note<kbd aria-hidden="true">X</kbd>
        </button>
      </div>
    </section>
  )
}
