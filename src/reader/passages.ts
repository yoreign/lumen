/** Group rendered text into paragraph or PDF line ranges only when the reader
 * requests keyboard selection. The native selection remains copyable. */
function passages(root: HTMLElement) {
  const ranges: Range[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const pdf = root.classList.contains('textLayer')
  let previous: string | Element | undefined
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    const parent = text.parentElement
    if (!parent || !text.data.trim()) continue
    const block = pdf
      ? parent.style.top || parent
      : parent.closest('p, h1, h2, h3, h4, h5, h6, li, pre, figcaption, blockquote, td, th, div') ||
        parent
    if (previous !== block) {
      const range = document.createRange()
      range.setStart(text, 0)
      ranges.push(range)
      previous = block
    }
    ranges[ranges.length - 1].setEnd(text, text.length)
  }
  return ranges
}

export interface PassageCursor {
  root: HTMLElement
  ranges: Range[]
  anchor: number
  current: number
}

export function movePassage(
  root: HTMLElement,
  box: HTMLElement,
  direction: 1 | -1,
  extend: boolean,
  cursor?: PassageCursor,
): PassageCursor | undefined {
  const selection = window.getSelection()
  const prior = cursor?.root === root ? cursor : undefined
  const ranges = prior?.ranges ?? passages(root)
  if (!selection || !ranges.length) return
  const bounds = box.getBoundingClientRect()
  const visible = () =>
    ranges.findIndex((range) => {
      const rect = range.getBoundingClientRect()
      return rect.height && rect.bottom > bounds.top + 6
    })
  const current = prior
    ? Math.max(0, Math.min(ranges.length - 1, prior.current + direction))
    : Math.max(0, visible())
  const anchor = prior && extend ? prior.anchor : current
  const first = ranges[Math.min(anchor, current)]
  const last = ranges[Math.max(anchor, current)]
  const range = first.cloneRange()
  range.setEnd(last.endContainer, last.endOffset)
  box.focus({ preventScroll: true })
  selection.removeAllRanges()
  selection.addRange(range)
  const rect = ranges[current].getBoundingClientRect()
  if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
    box.scrollTop += rect.top - bounds.top - 48
  }
  if (rect.left < bounds.left || rect.right > bounds.right)
    box.scrollLeft += rect.left - bounds.left - 12
  return { root, ranges, current, anchor }
}
