// PDF.js lays out separate, absolutely positioned text runs. Just beyond a
// line the browser can set the selection focus to the start or end of the
// entire page. Only correct a real mouse drag from ink into that blank space.
export function finishPdfDrag(event: PointerEvent) {
  const { target, clientX: x, clientY: y } = event
  if (!(target instanceof HTMLElement) || !target.classList.contains('textLayer')) return
  const selection = window.getSelection()
  if (
    !selection ||
    selection.isCollapsed ||
    selection.rangeCount !== 1 ||
    !(selection.anchorNode instanceof Text) ||
    !target.contains(selection.anchorNode)
  )
    return

  // Bound hit testing independently of page complexity. Probe both sides
  // on this row and prefer the closer edge in the gap between columns.
  for (let radius = 1; radius <= 128; radius *= 2) {
    let edge: { node: Text; offset: number; gap: number } | undefined
    for (const dx of [-radius, radius]) {
      const run = document.elementFromPoint(x + dx, y)
      if (
        !(run instanceof HTMLSpanElement) ||
        !target.contains(run) ||
        run.style.getPropertyValue('--rotate') ||
        run.getAttribute('role') === 'img' ||
        !(run.firstChild instanceof Text) ||
        !run.firstChild.data.trim()
      )
        continue
      const box = run.getBoundingClientRect()
      const right = x >= box.right
      const gap = right ? x - box.right : box.left - x
      if (y < box.top || y > box.bottom || gap < 0 || gap > 4 * box.height || (edge && edge.gap <= gap))
        continue
      const node = run.firstChild
      edge = { node, offset: right === (run.dir !== 'rtl') ? node.length : 0, gap }
    }
    if (edge) {
      // Keep the native anchor and direction, including backwards selection.
      selection.extend(edge.node, edge.offset)
      return
    }
  }
}
