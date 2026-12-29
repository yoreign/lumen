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
  children,
}: {
  kind: string
  label?: string
  dismiss: () => void
  cancel?: () => void
  guard?: Guard
  children: ReactNode
}) {
  const root = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = root.current!
    dialog.showModal()
    const first =
      dialog.querySelector<HTMLElement>('[data-initial-focus]') ??
      dialog.querySelector<HTMLElement>(
        kind === 'create' ? '.palette-row' : 'input:not([type=file]),textarea',
      )
    first?.focus()
    return () => dialog.close()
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
      <div className="modal-inner">
        <button className="icon-btn dismiss" title="Close" aria-label="Close" onClick={dismiss}>
          <X size={19} />
        </button>
        {children}
      </div>
    </dialog>
  )
}
