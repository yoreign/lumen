import {
  createContext,
  useState,
  useRef,
  useImperativeHandle,
  useLayoutEffect,
  type Ref,
  type ReactNode,
} from 'react'
import { useWorkspace, type Overlay } from './context'
type Prompt = Extract<Overlay, { kind: 'confirm' }>
export const EditControls = createContext<{ ask: (p: Prompt) => void; cancel: () => void }>(null!)
// Keep forms mounted while confirming a removal or an accidental dismissal,
// including Esc and clicks outside the native dialog.
export default function EditGuard({
  children,
  ref,
}: {
  children: ReactNode
  ref: Ref<{ cancel: () => void }>
}) {
  const { show } = useWorkspace()
  const [pending, ask] = useState<Prompt>()
  const body = useRef<HTMLDivElement>(null)
  // These edits exist only inside the mounted form. Guard a reload even
  // when the rest of the library and its automatic drafts are up to date.
  useLayoutEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (body.current?.querySelector('[data-unsaved=true]')) e.preventDefault()
    }
    window.addEventListener('beforeunload', before)
    return () => window.removeEventListener('beforeunload', before)
  }, [])
  const resume = () => {
    ask(undefined)
    requestAnimationFrame(() =>
      body.current?.querySelector<HTMLInputElement>('[data-initial-focus],textarea,input')?.focus(),
    )
  }
  function cancel() {
    if (pending) resume()
    else if (body.current?.querySelector('[data-unsaved=true]'))
      ask({
        kind: 'confirm',
        title: 'Discard changes?',
        description:
          'Your unsaved edits in this window will be lost. Previously saved work will stay as it is.',
        label: 'Discard changes',
        action: () => {},
      })
    else show(null)
  }
  useImperativeHandle(ref, () => ({ cancel }))
  return (
    <EditControls.Provider value={{ ask, cancel }}>
      <div
        data-edit-guard=""
        hidden={!!pending}
        ref={body}
        onKeyDown={(e) => {
          if (
            e.defaultPrevented ||
            e.nativeEvent.isComposing ||
            e.key !== 'Enter' ||
            !(e.ctrlKey || e.metaKey)
          )
            return
          const form = e.target instanceof Element && e.target.closest('form')
          if (form) {
            e.preventDefault()
            if (!e.repeat && !form.querySelector('button[type=submit]:disabled')) form.requestSubmit()
          }
        }}
      >
        {children}
      </div>
      {pending && (
        <div className="stack" role="alert">
          <h2>{pending.title}</h2>
          <p>{pending.description}</p>
          <div className="modal-actions wrap">
            <button autoFocus className="btn" onClick={resume}>
              Keep editing
            </button>
            <button
              className="btn danger"
              onClick={() => {
                show(null)
                pending.action()
              }}
            >
              {pending.label}
            </button>
          </div>
        </div>
      )}
    </EditControls.Provider>
  )
}
