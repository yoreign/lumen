import { useEffect, useRef, useState } from 'react'
import type { Book, Source } from './types'
import { loadDocument, type ReadingDocument } from './reader/document'
import { pageMatches } from './reader/pageText'

export type PassageHit = {
  source: Source
  title: string
  location: string
  before: string
  after: string
}

export type Scan = {
  hits: PassageHit[]
  failed: number
  total: number
  progress: string
  state: 'searching' | 'complete' | 'limit' | 'stopped'
}

const normalize = (text: string) => text.replace(/\s+/g, ' ').replace(/([.!?])([A-Z])/g, '$1 $2')
const maxPages = 100

// Explicit scans leave no second index of the learner's books on disk. Read
// one document at a time and keep just the first excerpt from each matching
// page. The in-book finder can step through every occurrence on that page.
export async function searchBooks(
  books: Book[],
  getBlob: (id: string) => Promise<Blob>,
  query: string,
  signal: AbortSignal,
  report: (next: Scan) => void,
) {
  const hits: PassageHit[] = []
  let failed = 0
  let lastUpdate = 0
  const update = (progress: string, state: Scan['state'] = 'searching') => {
    if (!signal.aborted) report({ hits: [...hits], failed, total: books.length, progress, state })
  }
  for (const [i, book] of books.entries()) {
    if (signal.aborted) return
    let doc: ReadingDocument | undefined
    const label = 'Book ' + (i + 1) + ' of ' + books.length
    update(label)
    try {
      const blob = await getBlob(book.id)
      if (signal.aborted) return
      doc = await loadDocument(blob, book.format)
      for (let page = 1; page <= doc.pages; page++) {
        if (signal.aborted) return
        const content = await doc.text(page)
        if (signal.aborted) return
        const match = pageMatches(content, query).next().value
        if (match) {
          const { text, start, end, lower, upper } = match
          hits.push({
            title: book.title,
            location: (book.format === 'pdf' ? 'p. ' : '§ ') + page,
            before:
              (start > lower + 60 ? '…' : '') +
              normalize(text.slice(Math.max(lower, start - 60), start)),
            after: normalize(text.slice(end, Math.min(upper, end + 95))) + (upper > end + 95 ? '…' : ''),
            source: {
              bookId: book.id,
              page,
              start,
              end,
              quote: text.slice(start, end).replace(/\s+/g, ' '),
            },
          })
          if (hits.length === maxPages)
            return update('Showing the first ' + maxPages + ' pages', 'limit')
        }
        // EPUB extraction can be synchronous for many chapters in a row.
        if (performance.now() - lastUpdate > 40) {
          lastUpdate = performance.now()
          update(label + ' · ' + page + ' / ' + doc.pages)
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
      }
    } catch {
      failed++
    } finally {
      doc?.destroy()
    }
  }
  update(hits.length + ' matching ' + (hits.length === 1 ? 'page' : 'pages'), 'complete')
}

export function useBookSearch(books: Book[], getBlob: (id: string) => Promise<Blob>) {
  const controller = useRef<AbortController | undefined>(undefined)
  const [scan, setScan] = useState<Scan>()
  useEffect(() => () => controller.current?.abort(), [])
  function stop() {
    controller.current?.abort()
    setScan(
      (prev) =>
        prev && { ...prev, state: 'stopped', progress: 'Stopped · ' + prev.hits.length + ' found' },
    )
  }
  function clear() {
    controller.current?.abort()
    setScan(undefined)
  }
  function start(query: string) {
    controller.current?.abort()
    controller.current = new AbortController()
    const { signal } = controller.current
    void searchBooks(books, getBlob, query, signal, setScan)
  }
  return { scan, stop, clear, start }
}
