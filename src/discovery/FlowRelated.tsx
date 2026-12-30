import { ChevronLeft, ChevronRight, Link2, ScanSearch } from 'lucide-react'
import { useMeaning } from '../assistant/useMeaning'
import { useCodexRanking } from '../assistant/ModelAid'
import { useMemo, useState } from 'react'
import type { Material } from '../FlowMaterial'
import Modal from '../Modal'
import type { Note } from '../types'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { reflectionQuery } from './flowMatches'
import { excerpt, type Suggestion } from './rank'
import { useSuggestionPool, useSuggestions } from './useSuggestions'
import './flowRelated.css'

function Evidence({ item }: { item: Suggestion }) {
  const part = excerpt(item.n, item.shared, '', 220)
  return (
    <article className="flow-match stack">
      <small>
        {item.semantic ? 'Similar language' : item.mention ? 'Title mentioned' : 'Shared words'}
        {item.shared.length > 0 && ' · ' + item.shared.join(' · ')}
      </small>
      <h3 dir="auto">{item.n.title}</h3>
      {(part.before || part.match || part.after) && (
        <>
          {part.kind === 'Source passage' && <small>Source passage</small>}
          <p dir="auto">
            {part.before}
            {part.match && <mark>{part.match}</mark>}
            {part.after}
          </p>
        </>
      )}
    </article>
  )
}

export function FlowRelated({
  material,
  explanation,
  title,
  candidates,
  waiting,
  choose,
  close,
}: {
  material: Material
  explanation: string
  title?: string
  candidates: Note[]
  waiting?: string
  choose: (id: string) => void
  close: () => void
}) {
  const { query, rows } = useMemo(
    () => reflectionQuery(material, explanation, title, candidates, waiting),
    [material, explanation, title, candidates, waiting],
  )
  const literal = useSuggestions(query, rows, 'reflection')
  const pool = useSuggestionPool(query, rows)
  const [semantic, setSemantic] = useState(false)
  const options = useMemo(
    () =>
      semantic
        ? pool.filter((n) => n !== query).map((n) => ({ n, shared: [], score: 0, cross: false }))
        : undefined,
    [pool, query, semantic],
  )
  const { matches, unavailable } = useMeaning(query, options, semantic)
  const found = semantic ? matches : literal
  const [cursor, setCursor] = useState(0)
  const { list, ranking } = useCodexRanking(
    query,
    found ?? [],
    semantic && !!found,
    () => setCursor(0),
    options,
  )
  const index = Math.min(cursor, Math.max(0, list.length - 1))
  const item = list[index]
  function move(delta: number) {
    if (list.length > 1) setCursor((index + list.length + delta) % list.length)
  }
  useStudyKeys(true, (e) => {
    if (
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.shiftKey ||
      e.repeat ||
      (e.target instanceof Element && e.target.closest('.model-aid'))
    )
      return
    if (e.key === 'j' || e.key === 'ArrowRight') move(1)
    else if (e.key === 'k' || e.key === 'ArrowLeft') move(-1)
    else if (e.key === 'Enter' && item && !(e.target instanceof HTMLButtonElement)) choose(item.n.id)
    else return
    e.preventDefault()
  })
  return (
    <Modal kind="related" label="Related main notes" dismiss={close}>
      <div className="flow-matches stack">
        <h2 tabIndex={-1} data-initial-focus>
          <ScanSearch size={19} aria-hidden="true" /> Related main notes
        </h2>
        <div className="row wrap" role="group" aria-label="Match main notes by">
          <button
            type="button"
            className="btn small-btn"
            aria-pressed={!semantic}
            onClick={() => {
              setSemantic(false)
              setCursor(0)
            }}
          >
            Shared words
          </button>
          <button
            type="button"
            className="btn small-btn"
            aria-pressed={semantic}
            onClick={() => {
              setSemantic(true)
              setCursor(0)
            }}
          >
            By meaning
          </button>
        </div>
        <p>
          {semantic
            ? 'An offline English model compares your opening lines with other notes. Check each suggestion.'
            : 'These matches use words from your reflection and what you read. Does a connection hold up?'}
        </p>
        {ranking}
        <div role="status" aria-atomic="true">
          {unavailable && !item ? (
            <p>The local model could not open. Try Shared words instead.</p>
          ) : !found ? (
            <p>Looking through your notes…</p>
          ) : item ? (
            <>
              <span className="sr-only">
                {index + 1} of {list.length}
              </span>
              <Evidence item={item} />
            </>
          ) : (
            <p>No clear matches. Try looking up a title or save without a second note.</p>
          )}
        </div>
        {list.length > 1 && (
          <div className="row flow-browse">
            <button
              className="icon-btn"
              aria-label="Previous match"
              aria-keyshortcuts="K"
              onClick={() => move(-1)}
            >
              <ChevronLeft size={17} />
              <kbd aria-hidden="true">K</kbd>
            </button>
            <span>
              {index + 1} / {list.length}
            </span>
            <button
              className="icon-btn"
              aria-label="Next match"
              aria-keyshortcuts="J"
              onClick={() => move(1)}
            >
              <kbd aria-hidden="true">J</kbd>
              <ChevronRight size={17} />
            </button>
          </div>
        )}
        <div className="row wrap flow-choices">
          <button className="btn" onClick={close}>
            Go back
          </button>
          {item && (
            <button className="btn primary" onClick={() => choose(item.n.id)}>
              <Link2 size={16} /> Use this note <kbd aria-hidden="true">Enter</kbd>
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
