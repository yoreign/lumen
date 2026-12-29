import type { Highlight, Source } from './types'

// Offsets index the original document. Whitespace in a saved quote can differ
// from that text, so retain both endpoints and any scroll hint verbatim.
export function fromHighlight(h: Highlight): Source {
  const { id, color: _color, ...source } = h
  return { ...source, highlightId: id }
}
