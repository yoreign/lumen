import type { Source } from '../types'
import type { ReadingDocument } from './document'
import { textMatches } from './text'

export type BookMatch = { source: Source; before: string; after: string }
type Group = { page: number; first: number; count: number; checkpoints: number[] }
const excerpt = (s: string) => s.replace(/\s+/g, ' ').replace(/([.!?])([A-Z])/g, '$1 $2')
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
export const resultSize = 24
const stride = 4096

// Keep the first batch of snippets, a count per matching page and one offset
// every 4,096 occurrences. A common term in a long chapter then permits a jump
// to the last result without scanning the entire chapter again.
export function bookSearch(doc: Pick<ReadingDocument, 'pages' | 'text'>, bookId: string, query: string) {
  const groups: Group[] = []
  const initial: BookMatch[] = []
  let total = 0
  let nextPage = 1
  let unreadable = false
  const snapshot = () => ({
    total,
    initial: initial.slice(),
    unreadable,
    complete: nextPage > doc.pages,
  })
  function result(text: string, page: number, start: number, end: number): BookMatch {
    const left = Math.max(0, start - 46)
    const right = Math.min(text.length, end + 72)
    return {
      source: { bookId, page, quote: excerpt(text.slice(start, end)), start, end },
      before: (left ? '…' : '') + excerpt(text.slice(left, start)),
      after: excerpt(text.slice(end, right)) + (right < text.length ? '…' : ''),
    }
  }

  async function scan(signal: AbortSignal, report: (progress: ReturnType<typeof snapshot>) => void) {
    while (nextPage <= doc.pages && !signal.aborted) {
      const page = nextPage
      const text = await doc.text(page).catch(() => {
        if (!signal.aborted) unreadable = true
        return ''
      })
      if (signal.aborted) return
      const first: BookMatch[] = []
      const checkpoints: number[] = []
      let count = 0
      for (const { start, end } of textMatches(text, query)) {
        if (total + count < resultSize) first.push(result(text, page, start, end))
        if (count % stride === 0) checkpoints.push(start)
        count++
        if (count % 16384 === 0) {
          await pause()
          if (signal.aborted) return
        }
      }
      // Commit a whole page at a time. Closing a narrow drawer pauses the
      // search, and reopening it continues without duplicating earlier hits.
      if (count) groups.push({ page, first: total, count, checkpoints })
      total += count
      initial.push(...first)
      nextPage++
      if (page === 1 || page % 8 === 0 || page === doc.pages) {
        report(snapshot())
        if (nextPage <= doc.pages) await pause()
      }
    }
  }

  async function batch(offset: number, signal: AbortSignal) {
    if (!offset) return initial.slice()
    const items: BookMatch[] = []
    const limit = offset + resultSize
    for (const { page, first, count, checkpoints } of groups) {
      if (first + count <= offset) continue
      if (first >= limit || signal.aborted) break
      const text = await doc.text(page)
      if (signal.aborted) break
      const checkpoint = Math.floor(Math.max(0, offset - first) / stride)
      let i = first + checkpoint * stride
      for (const { start, end } of textMatches(text, query, checkpoints[checkpoint])) {
        if (i >= offset) items.push(result(text, page, start, end))
        if (++i >= limit) break
      }
    }
    return items
  }
  return { scan, batch, snapshot }
}
