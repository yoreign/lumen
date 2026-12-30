import { useLayoutEffect, useRef } from 'react'

// Run alongside a form edit that mounts a field or changes its text. Waiting
// for the next animation frame can move focus back after the writer has
// already switched fields, sending the next keystroke to the wrong place.
export function useEditorFocus() {
  const pending = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    const focus = pending.current
    pending.current = null
    focus?.()
  })
  return (focus: () => void) => {
    pending.current = focus
  }
}
