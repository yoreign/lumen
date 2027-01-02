import type { Highlight } from './types'

export const colors = ['yellow', 'green', 'red', 'blue'] as const
export type MarkColor = (typeof colors)[number]
export type MarkStyle = 'highlight' | 'underline'
/** An editor choice belongs to the draft until its comment is saved. */
export type MarkEdit = { color: MarkColor; style: MarkStyle; hidden: boolean }

// Old archives keep their exact bytes until the reader changes a mark.
export function markColor(color: string): MarkColor {
  if (color === 'mint') return 'green'
  if (color === 'rose') return 'red'
  return colors.find((c) => c === color) ?? 'yellow'
}

export function markTerms(mark: Pick<Highlight, 'color' | 'style'>) {
  const color = markColor(mark.color)
  return [color, mark.style ?? 'highlight', color === 'green' ? 'mint' : color === 'red' ? 'rose' : '']
}
