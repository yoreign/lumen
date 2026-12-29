import { textMatches } from './findText'

export type PageText = string | { text: string; breaks?: readonly number[] }
export type PageMatch = { text: string; start: number; end: number; lower: number; upper: number }

// Search one contiguous run at a time. Keep both result and resume offsets
// page-relative, and bound surrounding excerpts to the same run as the hit.
export function* pageMatches(page: PageText, query: string, offset = 0): Generator<PageMatch, void> {
  if (!query.trim()) return
  const { text, breaks = [] } = typeof page === 'string' ? { text: page } : page
  let lower = 0
  for (let i = 0; i <= breaks.length; i++) {
    const upper = breaks[i] ?? text.length
    if (upper > offset) {
      const from = Math.max(offset, lower)
      for (const { start, end } of textMatches(text.slice(from, upper), query)) {
        yield { text, start: start + from, end: end + from, lower, upper }
      }
    }
    lower = upper
  }
}
