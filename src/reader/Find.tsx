import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Search } from 'lucide-react'
import type { Source } from '../types'
import type { ReadingDocument } from './document'
import { bookSearch, resultSize, type BookMatch } from './bookSearch'

type Visit = (page: number, source: Source) => void

// This state belongs to the open book. Following a match closes the drawer on
// a small screen, but subsequent Enter presses should continue at that match.
export function useBookSearch(doc: ReadingDocument | undefined, bookId: string, open: boolean) {
  const [query, setQuery] = useState('')
  const term = query.trim()
  const search = useMemo(
    () => (doc && term ? bookSearch(doc, bookId, term) : undefined),
    [doc, bookId, term],
  )
  const [progress, report] = useState(search?.snapshot())
  const [batch, setBatch] = useState<{ offset: number; items: BookMatch[] }>()
  const [selected, select] = useState(-1)
  const [loading, load] = useState(false)
  const [error, fail] = useState(false)
  const task = useRef<AbortSignal | null>(null)
  // Replace the previous matches before the next keystroke. Enter can
  // follow a paste before a passive effect has reset the old result count.
  useLayoutEffect(() => {
    setBatch(undefined)
    select(-1)
    fail(false)
  }, [search])
  useLayoutEffect(() => {
    load(false)
    report(search?.snapshot())
    if (!open || !search) return
    const controller = new AbortController()
    task.current = controller.signal
    const timer = window.setTimeout(() => void search.scan(controller.signal, report), 220)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [search, open])

  const items = batch?.items ?? progress?.initial ?? []
  const offset = batch?.offset ?? 0
  const total = progress?.total ?? 0
  const busy = !!term && !progress?.complete

  async function go(index: number, visit?: Visit) {
    const signal = task.current
    if (!search || !total || loading || !signal || signal.aborted) return
    if (busy && (index < 0 || index >= items.length)) return
    const next = (index + total) % total
    const start = Math.floor(next / resultSize) * resultSize
    let rows = items
    fail(false)
    if (start !== offset) {
      load(true)
      try {
        rows = await search.batch(start, signal)
        if (signal.aborted) return
        if (!rows.length) throw Error('No results')
        setBatch(start ? { offset: start, items: rows } : undefined)
      } catch {
        if (!signal.aborted) fail(true)
        return
      } finally {
        if (!signal.aborted) load(false)
      }
    }
    const source = rows[next - start]?.source
    select(visit ? next : -1)
    if (visit && source) visit(source.page, source)
  }
  return {
    query,
    setQuery,
    total,
    busy,
    loading,
    error,
    unreadable: progress?.unreadable,
    items,
    offset,
    selected,
    go,
  }
}

export default function Find({
  model,
  onVisit,
  label,
}: {
  model: ReturnType<typeof useBookSearch>
  onVisit: Visit
  label: string
}) {
  const { query, setQuery, items, offset, total, selected, busy, loading, error, unreadable, go } = model
  const choice = useRef<HTMLButtonElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const pending = useRef<number | null>(null)
  const paged = total > resultSize && !busy
  const last = offset + items.length
  function move(backward: boolean) {
    const index = selected >= 0 ? selected + (backward ? -1 : 1) : offset + (backward ? -1 : 0)
    if (busy && (index < 0 || index >= items.length)) pending.current = index
    else {
      pending.current = null
      void go(index, onVisit)
    }
  }
  // Enter can arrive during the debounce or before a long PDF finishes scanning.
  useEffect(() => {
    const index = pending.current
    if (index == null || (busy && (index < 0 || index >= items.length))) return
    pending.current = null
    if (total) void go(index, onVisit)
  }, [busy, items.length, total])
  useEffect(() => {
    if (selected >= 0) choice.current?.scrollIntoView({ block: 'nearest' })
    else first.current?.scrollIntoView({ block: 'nearest' })
  }, [offset, selected])
  return (
    <div className="reader-find">
      <div className="reader-find-controls">
        <label className="reader-search">
          <Search size={16} />
          <input
            aria-label="Find in book"
            aria-description="Enter moves to the next match. Shift+Enter goes back. Page Up and Page Down browse result pages."
            autoFocus
            type="search"
            placeholder="Find in book"
            maxLength={160}
            value={query}
            onChange={(e) => {
              pending.current = null
              setQuery(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault()
                move(e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey))
              } else if (paged && (e.key === 'PageDown' || e.key === 'PageUp')) {
                e.preventDefault()
                if (e.key === 'PageDown' && last < total) void go(last)
                if (e.key === 'PageUp' && offset) void go(offset - resultSize)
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
                : loading
                  ? 'Loading matches…'
                  : total
                    ? (selected >= 0 ? selected + 1 + ' of ' : '') +
                      total +
                      (total === 1 ? ' match' : ' matches')
                    : 'No matches found.'}
          </small>
          {!!total && (
            <>
              <button
                className="icon-btn"
                disabled={loading || (busy && selected < 1)}
                onClick={() => move(true)}
                aria-label="Previous match"
                title="Previous match (Shift+Enter)"
              >
                <ChevronUp size={16} />
              </button>
              <button
                className="icon-btn"
                disabled={loading || (busy && selected + 1 >= items.length)}
                onClick={() => move(false)}
                aria-label="Next match"
                title="Next match (Enter)"
              >
                <ChevronDown size={16} />
              </button>
            </>
          )}
        </div>
        {paged && (
          <nav className="reader-find-pages" aria-label="Search result pages">
            <button
              className="icon-btn"
              disabled={!offset || loading}
              aria-label="Earlier matches"
              title="Earlier matches (Page Up)"
              onClick={() => void go(offset - resultSize)}
            >
              <ChevronLeft size={15} />
            </button>
            <small>
              {offset + 1}–{last} of {total}
            </small>
            <button
              className="icon-btn"
              disabled={last >= total || loading}
              aria-label="Later matches"
              title="Later matches (Page Down)"
              onClick={() => void go(last)}
            >
              <ChevronRight size={15} />
            </button>
          </nav>
        )}
        {unreadable && <small>Some {label.toLowerCase()}s could not be searched.</small>}
        {error && <small role="alert">Couldn’t open these matches. Try again.</small>}
      </div>
      {items.map((item, i) => {
        const index = offset + i
        return (
          <button
            key={index}
            onClick={() => void go(index, onVisit)}
            aria-current={selected === index ? 'location' : undefined}
            ref={selected === index ? choice : i === 0 ? first : undefined}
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
        )
      })}
    </div>
  )
}
