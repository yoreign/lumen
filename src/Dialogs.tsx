import { trial } from './edition'
import { ReviewPlan } from './ReviewPlan'
import { Settings } from './settings/Settings'
import { lazy, useRef, type ReactNode } from 'react'
import { EntryReview, BookReview } from './zettel/DeletionReview'
import ForecastDialog from './forecast/ForecastDialog'
import { TimerPanel } from './FocusClock'
import MapCard from './mapStudy/MapCard'
import EditGuard from './EditGuard'
import { DescribeLink } from './DescribeLink'
import BookNotebook from './reader/BookNotebook'
import BoardDialogs from './studio/BoardDialogs'
import MapDialogs from './maps/MapDialogs'
import ImportBook from './library/ImportBook'
import MapRecall from './MapRecall'
import NoteHistory from './NoteHistory'
import { Connection } from './Connection'
import Modal from './Modal'
import { ArrowRight } from 'lucide-react'
import { useWorkspace, collectionActions, type Overlay } from './context'
import { BookDetails, ShelfForm } from './library/Organizers'
import { MarkdownTransfer } from './MarkdownTransfer'
import { Body } from './Notes'
import { PassagePicker } from './zettel/Extract'
import { NoteActions } from './zettel/NoteActions'
import science from '../docs/science.md?raw'
import guide from '../docs/try-lumen.md?raw'
const StoragePanel = lazy(() => import('./storage/StoragePanel'))
export default function Dialogs({ overlay: o }: { overlay: Overlay }) {
  const { show, store, data } = useWorkspace()
  const close = () => show(null)
  const editGuard = useRef<{ cancel: () => void }>(null)
  const dismiss = () => {
    if (store.snapshot().status === 'restoring') return
    if (editGuard.current) return editGuard.current.cancel()
    close()
  }
  function body(): ReactNode {
    switch (o.kind) {
      case 'mapDetails':
      case 'mapReason':
      case 'mapMembers':
      case 'mapIdeas':
      case 'placeOnMap':
        return (
          <EditGuard ref={editGuard}>
            <MapDialogs action={o} />
          </EditGuard>
        )
      case 'boards':
      case 'newBoard':
      case 'renameBoard':
      case 'collect':
      case 'evidence':
      case 'publish':
      case 'pin':
        return (
          <EditGuard ref={editGuard}>
            <BoardDialogs action={o} />
          </EditGuard>
        )
      case 'forecast':
        return (
          <EditGuard ref={editGuard}>
            <ForecastDialog noteId={o.noteId} />
          </EditGuard>
        )
      case 'plan':
        return (
          <EditGuard ref={editGuard}>
            <ReviewPlan />
          </EditGuard>
        )
      case 'mapCard':
        return <MapCard id={o.id} hide={o.hide} />
      case 'describe':
        return (
          <EditGuard ref={editGuard}>
            <DescribeLink
              from={o.from}
              to={o.to}
              directed={o.directed}
              proposed={o.proposed}
              onCreated={o.onCreated}
            />
          </EditGuard>
        )
      case 'extract':
        return <PassagePicker id={o.id} />
      case 'removeBook':
        return <BookReview id={o.id} />
      case 'removeMark':
        return <EntryReview markId={o.id} />
      case 'removeNote':
        if (data.notes.some((n) => n.id === o.id && n.role === 'reference' && n.source))
          return <EntryReview id={o.id} />
        return <NoteActions key={o.kind + o.id} id={o.id} remove />
      case 'linkNote':
        return <NoteActions key={o.kind + o.id} id={o.id} remove={false} />
      case 'bookDetails':
        return <BookDetails id={o.id} />
      case 'shelf':
        return <ShelfForm previous={o.name} onSave={o.onSave} />
      case 'bookNotebook':
        return <BookNotebook id={o.id} entryId={o.entryId} />
      case 'history':
        return <NoteHistory id={o.id} />
      case 'recallMap':
        return <MapRecall id={o.id} />
      case 'connection':
        return <Connection left={o.left} right={o.right} />
      case 'markdown':
        return <MarkdownTransfer />
      case 'storage':
        return <StoragePanel />
      case 'protectFigures':
        return (
          <div className="stack">
            <h2>Finish your diagram draft first</h2>
            <p role="alert">
              Lumen couldn’t keep a separate copy of an image you’re editing. Your library is unchanged.
              Resume the flashcard under New, then save or discard the draft before trying again.
            </p>
            <div className="modal-actions">
              <button
                data-initial-focus
                className="btn primary"
                onClick={() => show({ kind: 'create' })}
              >
                Open drafts
              </button>
            </div>
          </div>
        )
      case 'restoreFailure':
        if (o.operation !== 'backup')
          return (
            <div className="stack">
              <h2>{collectionActions[o.operation].failed}</h2>
              <p role="alert">
                {o.reason ??
                  (o.changed
                    ? 'The library changed or another save is in progress. Check the latest changes and try again.'
                    : 'The browser could not save the changes. Your previous library is intact. Check available storage and try again.')}
              </p>
              <div className="modal-actions">
                <button data-initial-focus className="btn primary" onClick={close}>
                  Close message
                </button>
              </div>
            </div>
          )
        return (
          <div className="stack">
            <h2>Backup was not restored</h2>
            <p role="alert">
              {o.changed
                ? trial
                  ? 'The trial changed. Finish your edits and choose the backup again without reloading.'
                  : 'The library changed while this backup was open. Save or copy unfinished work, then reload this tab before choosing the file again.'
                : 'The browser could not save the replacement. Your previous library and drafts are unchanged. Check available storage and try again.'}
            </p>
            <div className="modal-actions">
              <button
                data-initial-focus
                className="btn primary"
                onClick={o.changed ? close : () => show({ kind: 'settings' })}
              >
                {o.changed ? 'Close message' : 'Back to settings'}
              </button>
            </div>
          </div>
        )
      case 'timer':
        return <TimerPanel />
      case 'settings':
        return <Settings initial={o.section} />
      case 'guide':
        return (
          <div className="stack">
            <Body preview text={guide} />
            <button className="inline-action" onClick={() => show({ kind: 'science' })}>
              Learning science and references <ArrowRight size={16} />
            </button>
          </div>
        )
      case 'science':
        return <Body text={science} />
      case 'import':
        return <ImportBook />
      case 'confirm':
        return (
          <div className="stack">
            <h2>{o.title}</h2>
            <p>{o.description}</p>
            <div className="modal-actions">
              <button className="btn" onClick={close}>
                Cancel
              </button>
              <button
                className={'btn ' + (o.tone ?? 'danger')}
                onClick={() => {
                  close()
                  o.action()
                }}
              >
                {o.label}
              </button>
            </div>
          </div>
        )
    }
  }
  return (
    <Modal
      kind={o.kind}
      dismiss={dismiss}
      guard={editGuard}
      saving={
        ['removeBook', 'removeNote', 'removeMark', 'history'].includes(o.kind) &&
        store.snapshot().status === 'restoring'
      }
    >
      {body()}
    </Modal>
  )
}
