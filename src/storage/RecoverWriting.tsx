import { FilePenLine, RotateCcw } from 'lucide-react'
import Modal from '../Modal'
import { useWorkspace } from '../context'
import { displayWriting, resumeWriting, submitWriting, type Recovered } from './interrupted'
import './recovery.css'

export function RecoverWriting({
  item,
  next,
  destination,
}: {
  item: Recovered
  next: () => void
  destination: (page: 'studio' | 'flow', id?: string) => void
}) {
  const { store, data, toast } = useWorkspace()
  const { status } = store.snapshot()
  const match = resumeWriting(data, item)
  const canResume = match && status === 'saved'
  const label =
    item.boardTitle ??
    (match?.page === 'flow'
      ? (data.notes.find((note) => note.id === match.id)?.title ??
        data.books.find((book) => book.id === data.flow?.passage?.bookId)?.title)
      : undefined)
  function keep() {
    next()
    toast('Writing kept in New → Resume main note.')
  }
  function resume() {
    // Recheck the live values. A dialog is never permission to replace
    // a newer answer from a different tab or another session.
    const result = submitWriting(store, item, () => toast('Recovered writing saved.'))
    if (!result) return keep()
    next()
    destination(result.page, result.id)
  }
  const preview = (
    <dl tabIndex={0} aria-label="Recovered text">
      {displayWriting(item).map(({ label, text }, index) => (
        <div key={index}>
          <dt>{label}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  )
  return (
    <Modal kind="recovery" dismiss={keep}>
      <div className="writing-rescue">
        <div className="row">
          <FilePenLine size={16} /> {item.mode} · Interrupted save
        </div>
        <h2>Recover your writing</h2>
        {label && <strong className="rescue-destination">{label}</strong>}
        <p>
          Lumen recovered text that didn’t reach your library.{' '}
          {item.concealed
            ? 'Your earlier synthesis stays separate from your answer from memory.'
            : canResume
              ? 'Resume where you left off, or keep a separate note draft.'
              : match && status === 'saving'
                ? 'Wait for the previous save to finish or keep a separate note draft.'
                : 'Keep a separate copy to avoid changing your current work.'}
        </p>
        {item.concealed ? (
          <details>
            <summary>Show earlier writing</summary>
            {preview}
          </details>
        ) : (
          preview
        )}
        <p>
          To keep a draft, reopen it from <strong>New → Resume main note</strong> and save before closing
          this tab.
        </p>
        <div className="row wrap">
          {canResume && (
            <button className="btn primary" onClick={resume} data-initial-focus>
              <RotateCcw size={15} /> Resume in {item.mode}
            </button>
          )}
          <button
            className={'btn' + (canResume ? '' : ' primary')}
            onClick={keep}
            data-initial-focus={canResume ? undefined : true}
          >
            Keep as draft
          </button>
        </div>
      </div>
    </Modal>
  )
}
