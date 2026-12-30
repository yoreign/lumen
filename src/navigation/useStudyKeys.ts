import { useEffectEvent, useLayoutEffect } from 'react'

// A view should already respond when its controls first appear. Attaching in a
// passive effect leaves a gap after paint, and can keep a hidden view listening
// during a Suspense transition. Read the latest selection without rebinding.
export function useStudyKeys(active: boolean, handle: (event: KeyboardEvent) => void) {
  const invoke = useEffectEvent(handle)
  useLayoutEffect(() => {
    if (!active) return
    function key(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented) return
      // Keep native disclosure controls usable while studying by keyboard.
      if (
        (event.key === ' ' || event.key === 'Enter') &&
        event.target instanceof Element &&
        event.target.closest('summary')
      )
        return
      invoke(event)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [active])
}
