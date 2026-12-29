import { BookOpenCheck } from 'lucide-react'
import Modal from './Modal'
import type { ReactNode } from 'react'
import type { Note, Source } from './types'

export function CitationChange({ source, location }: { source?: Source; location?: string }) {
  if (!source) return <p>This reflection will have no book citation.</p>
  const message = 'This reflection will cite ' + (location || 'the current passage') + '.'
  if (!source.quote) return <p>{message}</p>
  return (
    <details>
      <summary>{message} View passage</summary>
      <p>{source.quote}</p>
    </details>
  )
}

export function FlowSourceReview({
  note,
  question,
  answer,
  citation,
  close,
  revise,
  save,
}: {
  note: Note
  question: string
  answer: string
  citation: ReactNode
  close: () => void
  revise: () => void
  save: () => void
}) {
  return (
    <Modal kind="source-check" label="Check your reflection" dismiss={close}>
      <div className="flow-review stack">
        <h2 data-initial-focus tabIndex={-1}>
          <BookOpenCheck size={19} /> Check your reflection
        </h2>
        <p>
          The starting note changed. Saving links your answer to the current version of{' '}
          <strong>{note.title}</strong>.
        </p>
        {citation}
        <details>
          <summary>Current note</summary>
          {note.question && <p>{note.question}</p>}
          <p>{note.body || note.source?.quote || note.title}</p>
        </details>
        <div>
          <h3>Question for later</h3>
          <p>{question || 'No question will be saved.'}</p>
          <h3>Your answer</h3>
          <p>{answer}</p>
        </div>
        <div className="modal-actions wrap">
          <button className="btn" onClick={close}>
            Go back
          </button>
          <button className="btn" onClick={revise}>
            Edit answer
          </button>
          <button className="btn primary" onClick={save}>
            Save reflection
          </button>
        </div>
      </div>
    </Modal>
  )
}
