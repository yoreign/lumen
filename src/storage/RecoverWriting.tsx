import { FilePenLine, RotateCcw } from 'lucide-react'
import { finishDraft } from '../drafts'
import Modal from '../Modal'
import { useWorkspace } from '../context'
import { fieldLabel, resumeWriting, type Recovered } from './interrupted'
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
  const { store, data, write, toast } = useWorkspace()
  const canResume = store.snapshot().status === 'saved' && resumeWriting(data, item)
  function keep() {
    next()
    toast('Writing kept in New → Resume note.')
  }
  function resume() {
    // Recheck the live values. A dialog is never permission to replace
    // a newer answer from a different tab or another session.
    const snapshot = store.snapshot()
    const result = snapshot.status === 'saved' && resumeWriting(snapshot.data, item)
    if (!result) return keep()
    write(() => result.data)
    finishDraft(store, item.draftId, () => toast('Recovered writing saved.'))
    next()
    destination(result.page, result.id)
  }
  return (
    <Modal kind="recovery" dismiss={keep}>
      <div className="writing-rescue">
        <div className="row">
          <FilePenLine size={16} /> {item.mode} · Interrupted save
        </div>
        <h2>Recover your writing</h2>
        <p>
          Lumen recovered text that didn’t reach your library.{' '}
          {canResume
            ? 'Resume where you left off, or keep a separate note draft.'
            : 'The original task has changed. Keep a separate copy in this tab.'}
        </p>
        <dl tabIndex={0} aria-label="Recovered text">
          {item.parts.map(({ field, text }, index) => (
            <div key={index}>
              <dt>{fieldLabel[field]}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p>
          To keep a draft, reopen it from <strong>New → Resume note</strong> and save before closing this
          tab.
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
