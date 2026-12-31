import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { X } from 'lucide-react'
import './dialogs.css'

type Guard = RefObject<{ cancel: () => void } | null>

// All workspace dialogs have a single focus, close and cancellation contract.
// A native modal makes the rest of the workspace inert for keyboard and touch.
export default function Modal({
  kind,
  label,
  dismiss,
  cancel = dismiss,
  guard,
  saving = false,
  children,
}: {
  kind: string
  label?: string
  dismiss: () => void
  cancel?: () => void
  guard?: Guard
  saving?: boolean
  children: ReactNode
}) {
  const root = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = root.current!
    dialog.showModal()
    const first =
      dialog.querySelector<HTMLElement>('[data-initial-focus]') ??
      dialog.querySelector<HTMLElement>(
        kind === 'create' ? '.palette-row.selected' : 'input:not([type=file]),textarea',
      )
    first?.focus()
    const actions = dialog.querySelector<HTMLElement>('.sticky-actions')
    if (!actions) return () => dialog.close()

    // Native focus scrolling can leave the caret behind a sticky save bar,
    // especially after rotating a phone or opening a keyboard.
    function revealField() {
      const field = dialog.querySelector(
        'textarea:focus, input:focus:not([type=checkbox], [type=radio])',
      )
      if (!field || !actions || getComputedStyle(actions).position !== 'sticky') return
      const top = dialog.getBoundingClientRect().top + 10
      const bottom = actions.getBoundingClientRect().top - 12
      const box = field.getBoundingClientRect()
      if (box.height > bottom - top) return
      if (box.bottom > bottom) dialog.scrollTop += Math.ceil(box.bottom - bottom)
      else if (box.top < top) dialog.scrollTop -= Math.ceil(top - box.top)
    }
    const observer = new ResizeObserver(revealField)
    observer.observe(dialog)
    observer.observe(actions)
    observer.observe(dialog.firstElementChild!)
    dialog.addEventListener('focusin', revealField)
    return () => {
      observer.disconnect()
      dialog.removeEventListener('focusin', revealField)
      dialog.close()
    }
  }, [kind])
  return (
    <dialog
      ref={root}
      aria-label={
        label ?? (kind === 'timer' ? 'Focus timer' : kind === 'forecast' ? 'One-day check' : kind)
      }
      className={'modal modal-' + kind}
      onKeyDown={(e) => {
        // Repeated native cancellation can otherwise close the parent of
        // an unsaved-changes prompt.
        if (!guard?.current || e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing)
          return
        e.preventDefault()
        if (!e.repeat) dismiss()
      }}
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
      onClick={(e) => {
        if (e.target === root.current && kind !== 'note' && kind !== 'card') dismiss()
      }}
    >
      {saving && (
        <div role="status" className="modal-saving">
          Saving… Keep this tab open.
        </div>
      )}
      <div className="modal-inner" inert={saving}>
        <button className="icon-btn dismiss" title="Close" aria-label="Close" onClick={dismiss}>
          <X size={19} />
        </button>
        {children}
      </div>
    </dialog>
  )
}
