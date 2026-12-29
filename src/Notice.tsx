import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import type { SavedItem } from './context'

export type NoticeValue = { text: string; item?: SavedItem }
export function Notice({
  notice,
  open,
  dismiss,
}: {
  notice: NoticeValue
  open: () => void
  dismiss: () => void
}) {
  const [paused, pause] = useState(false)
  useEffect(() => {
    if (paused) return
    const id = setTimeout(dismiss, notice.item ? 7800 : 3200)
    return () => clearTimeout(id)
  }, [paused, notice, dismiss])
  const action = notice.item?.kind
  return (
    <div
      className={'toast' + (action ? ' with-action' : '')}
      onFocusCapture={() => pause(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) pause(false)
      }}
      onPointerEnter={() => pause(true)}
      onPointerLeave={(e) => {
        if (!e.currentTarget.contains(document.activeElement)) pause(false)
      }}
    >
      <span role="status">{notice.text}</span>
      {action && (
        <>
          <button
            className="notice-action"
            type="button"
            aria-label={action === 'note' ? 'Open saved note' : 'Practice saved card'}
            title={action === 'note' ? 'Open this note (G O)' : 'Try this card without grading it (G O)'}
            onClick={open}
          >
            {action === 'note' ? 'Open saved note' : 'Practice'}
            <kbd aria-hidden="true">G O</kbd>
          </button>
          <button
            className="notice-close"
            type="button"
            aria-label="Dismiss confirmation"
            onClick={dismiss}
          >
            <X size={15} />
          </button>
        </>
      )}
    </div>
  )
}
