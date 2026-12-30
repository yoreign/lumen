import { useEffect, useMemo, useState } from 'react'
import type { Note } from '../types'
import { suggestionIndex, recommendationPass, suggestions } from '../links'
import { isMain } from '../zettel/branches'
import {
  boundedQuotes,
  textLimit,
  visible,
  type Suggestion,
  type SuggestionMode,
  type Filter,
} from './rank'
import { sourcesOf } from '../zettel/references'
import type { ScanMessage, Scored } from './scanner.worker'
import { useVisibility } from '../assistant/visibility'

// Copy only the bounded text needed for discovery. Links in this private
// message are adjacency lists, including incoming and wiki references.
function row(n: Note, links?: Set<string>): Note {
  const { id, title, body, tags, created, updated } = n
  const source = sourcesOf(n)[0]
  return {
    id,
    title: title.slice(0, textLimit + 1),
    body: body.slice(0, textLimit),
    tags,
    created,
    updated,
    source: source ? { ...source, quote: boundedQuotes(n) } : undefined,
    links: links ? [...links] : [],
  }
}
function compare(note: Note, notes: Note[], mode: SuggestionMode, done: (items: Suggestion[]) => void) {
  const { byId, adjacent } = suggestionIndex(notes, mode)
  let worker: Worker | undefined
  let timer: number
  let frame: number
  let stopped = false
  function stop() {
    stopped = true
    worker?.terminate()
    clearTimeout(timer)
    cancelAnimationFrame(frame)
  }
  function finish(result: Suggestion[]) {
    if (stopped) return
    stop()
    done(result)
  }
  // A restrictive browser or an earlier, incomplete offline installation
  // may disallow workers. Yield between batches in that case.
  function fallback() {
    if (stopped) return
    worker?.terminate()
    clearTimeout(timer)
    const pass = recommendationPass(note, notes, mode)
    function batch() {
      const end = performance.now() + 6
      do {
        const next = pass.next()
        if (next.done) {
          finish(next.value)
          return
        }
      } while (performance.now() < end)
      frame = requestAnimationFrame(batch)
    }
    frame = requestAnimationFrame(batch)
  }
  function begin() {
    try {
      const task = new Worker(new URL('./scanner.worker.ts', import.meta.url), { type: 'module' })
      worker = task
      task.onmessage = ({ data }: MessageEvent<Scored[]>) => {
        finish(
          data.map(({ n, via, ...values }) => ({
            ...values,
            n: byId.get(n)!,
            via: via ? byId.get(via) : undefined,
          })),
        )
      }
      task.onerror = (e) => {
        e.preventDefault()
        fallback()
      }
      task.onmessageerror = fallback
      let index = 0
      function send() {
        if (stopped) return
        const rows: Note[] = []
        let bytes = 0
        while (index < notes.length && rows.length < 256 && bytes < 512 * 1024) {
          const original = notes[index++]
          if (!isMain(original)) continue
          const entry = row(original, adjacent.get(original.id))
          bytes += 2 * (entry.body.length + entry.title.length + (entry.source?.quote.length ?? 0))
          rows.push(entry)
        }
        try {
          task.postMessage({ rows } satisfies ScanMessage)
          if (index === notes.length) task.postMessage({ start: note.id, mode } satisfies ScanMessage)
          else timer = window.setTimeout(send, 0)
        } catch {
          fallback()
        }
      }
      send()
    } catch {
      fallback()
    }
  }
  // Avoid starting a library scan for each note passed with J/K.
  timer = window.setTimeout(begin, 90)
  return stop
}
// Keep concealed answers out of both the displayed matches and the shared
// connection used to explain a match. Manual navigation uses the full library.
export function useSuggestionPool(note: Note, all: Note[]) {
  const allowed = useVisibility()
  return useMemo(() => {
    if (!allowed.concealed) return all
    return allowed.note(note) ? all.filter(allowed.note) : []
  }, [allowed, note, all])
}

export function useSuggestions(note: Note, all: Note[], mode: SuggestionMode = 'top') {
  const notes = useSuggestionPool(note, all)
  const immediate = useMemo(
    () =>
      !isMain(note) || !notes.length
        ? empty
        : notes.length <= 120 &&
            notes.reduce(
              (size, n) => sourcesOf(n).reduce((sum, s) => sum + s.quote.length, size + n.body.length),
              0,
            ) < 90000
          ? suggestions(note, notes, mode)
          : undefined,
    [note, notes, mode],
  )
  const [later, setLater] = useState<{
    note: Note
    notes: Note[]
    mode: SuggestionMode
    items: Suggestion[]
  }>()
  useEffect(() => {
    if (immediate) return
    return compare(note, notes, mode, (items) => setLater({ note, notes, mode, items }))
  }, [note, notes, mode, immediate])
  return (
    immediate ??
    (later?.note === note && later.notes === notes && later.mode === mode ? later.items : undefined)
  )
}

const empty: Suggestion[] = []
export function useFiltered(found: Suggestion[] | undefined, filter: Filter, query: string) {
  const [result, setResult] = useState<{
    found: Suggestion[]
    filter: Filter
    query: string
    list: Suggestion[]
  }>()
  const immediate = useMemo(() => {
    if (!found) return
    if (query && found.length > 150) return
    return visible(found, filter, query)
  }, [found, filter, query])
  useEffect(() => {
    if (!found || immediate) return
    const list: Suggestion[] = []
    let next = 0
    let frame: number
    function search(items: Suggestion[]) {
      const end = performance.now() + 6
      do {
        list.push(...visible(items.slice(next, next + 32), filter, query))
        next += 32
      } while (next < items.length && performance.now() < end)
      if (next < items.length) frame = requestAnimationFrame(() => search(items))
      else setResult({ found: items, filter, query, list })
    }
    const key = window.setTimeout(() => search(found), 75)
    return () => {
      clearTimeout(key)
      cancelAnimationFrame(frame)
    }
  }, [found, immediate, filter, query])
  const list =
    immediate ??
    (result && result.found === found && result.filter === filter && result.query === query
      ? result.list
      : undefined)
  return { list: list ?? empty, busy: list === undefined }
}
