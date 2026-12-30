import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useWorkspace, type SavedItem } from './context'
import { inInbox, roleNames, roleOf } from './zettel/roles'
import { afterSave } from './drafts'
import { saveNote } from './versions'
import { setFlag } from './zettel/references'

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
  const { data, write, toast, store } = useWorkspace()
  const followUp =
    notice.item?.followUp && data.notes.find((n) => n.id === notice.item?.followUp && inInbox(n))
  const [paused, pause] = useState(false)
  useEffect(() => {
    if (paused) return
    const id = setTimeout(dismiss, notice.item?.undo ? 16000 : notice.item ? 7800 : 3200)
    return () => clearTimeout(id)
  }, [paused, notice, dismiss])
  const action = notice.item?.kind
  const savedNote = action === 'note' && data.notes.find((n) => n.id === notice.item?.id)
  const label = savedNote
    ? 'Open saved ' + roleNames[roleOf(savedNote)].toLowerCase()
    : 'Open saved note'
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
      {notice.item?.undo && (
        <button className="notice-action" onClick={notice.item.undo}>
          Undo split
        </button>
      )}
      {followUp && !notice.item?.undo && (
        <button
          className="notice-action"
          onClick={() => {
            write((d) =>
              followUp.role === 'reference'
                ? setFlag(d, followUp.id, false)
                : saveNote(d, followUp, { ...followUp, filed: true, updated: Date.now() }),
            )
            afterSave(
              store,
              () => toast(followUp.role === 'reference' ? 'Flag removed' : 'Fleeting note filed'),
              true,
            )
          }}
        >
          {followUp.role === 'reference' ? 'Remove flag' : 'File fleeting note'}
        </button>
      )}
      {action && (
        <>
          <button
            className="notice-action"
            type="button"
            aria-label={action === 'note' ? label : 'Practice saved flashcard'}
            title={
              action === 'note' ? 'Open this note (G O)' : 'Try this flashcard without grading it (G O)'
            }
            onClick={open}
          >
            {action === 'note' ? label : 'Practice'}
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
