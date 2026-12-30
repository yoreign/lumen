import { useLayoutEffect, useMemo, useState } from 'react'
import type { Library } from '../types'
import { prepareSearch, type Scope, type Hit, type SearchAction } from './workspaceSearch'

export const scopes = [
  ['all', 'All'],
  ['note', 'Notes'],
  ['card', 'Flashcards'],
  ['book', 'Books'],
  ['bookmark', 'Bookmarks'],
  ['highlight', 'Highlights'],
  ['board', 'Boards'],
  ['map', 'Maps'],
  ['action', 'Actions'],
] as const

/** One visible and editable scope. A leading backslash looks for a literal prefix. */
export function parseQuery(q: string): { scope: Scope; term: string } {
  const text = q.trim()
  if (text.startsWith('\\')) return { scope: 'all', term: text.slice(1) }
  const prefix = text.match(/^(>|(note|flashcard|card|book|bookmark|highlight|board|map|action)s?:)\s*/i)
  if (!prefix) return { scope: 'all', term: text }
  return {
    scope: (prefix[2]?.toLowerCase().replace('flashcard', 'card') as Scope) || 'action',
    term: text.slice(prefix[0].length),
  }
}

export function scopedQuery(scope: Scope, term: string) {
  if (scope === 'all')
    return (parseQuery(term).scope === 'all' && !term.startsWith('\\') ? '' : '\\') + term
  return (scope === 'action' ? '> ' : scope + ': ') + term
}

type Found = { request: () => Generator<void, Hit[]>; rows: Hit[] }

/** A stale query cannot select rows from its predecessor. Keep small searches
 * in the current frame and let larger searches yield between bounded batches. */
export function useWorkspaceSearch(
  data: Library,
  actions: SearchAction[],
  scope: Scope,
  term: string,
  skip: boolean,
) {
  const { notes, cards, books, highlights, boards } = data
  const prepare = useMemo(() => {
    let search: ReturnType<typeof prepareSearch> | undefined
    return () => {
      search ??= prepareSearch({ notes, cards, books, highlights, boards })
      return search
    }
  }, [notes, cards, books, highlights, boards])
  const request = useMemo(
    () => (skip ? undefined : () => prepare()(scope, term, actions)),
    [skip, prepare, scope, term, actions],
  )
  const [found, done] = useState<Found>()
  useLayoutEffect(() => {
    if (!request) return
    const generator = request()
    let timer: number | undefined
    function run() {
      const until = performance.now() + 6
      let passes = 0
      do {
        const result = generator.next()
        if (result.done) {
          done({ request: request!, rows: result.value })
          return
        }
      } while (++passes < 50 && performance.now() < until)
      timer = window.setTimeout(run, 0)
    }
    run()
    return () => window.clearTimeout(timer)
  }, [request])
  const ready = !!request && request === found?.request
  return { loading: !!request && !ready, rows: ready ? found.rows : [], request }
}
