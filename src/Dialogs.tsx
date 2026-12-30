import { separateMapSources } from './maps/legacy'
import { EntryReview, BookReview } from './zettel/DeletionReview'
import { RestorePreview, type Replacement } from './storage/RestorePreview'
import { noteCounts } from './storage/inventory'
import { BackupDrafts } from './storage/BackupDrafts'
import { trial, assetUrl } from './edition'
import { Opening } from './navigation/Opening'
import ForecastDialog from './forecast/ForecastDialog'
import { TimerPanel } from './FocusClock'
import { ReviewPlan, PlanSetting } from './ReviewPlan'
import MapCard from './mapStudy/MapCard'
import EditGuard from './EditGuard'
import { DescribeLink } from './DescribeLink'
import BookNotebook from './reader/BookNotebook'
import BoardDialogs from './studio/BoardDialogs'
import MapDialogs from './maps/MapDialogs'
import ImportBook from './library/ImportBook'
import MapRecall from './MapRecall'
import NoteHistory from './NoteHistory'
import { appearances, chooseAppearance, getAppearance, watchAppearance } from './appearance'
import { Connection } from './Connection'
import Modal from './Modal'
import { Offline } from './Offline'
import { CodexSetting } from './assistant/CodexSetting'
import { canConnect } from './assistant/codex'
import { lazy, useMemo, useSyncExternalStore, useState, useEffect, useRef, type ReactNode } from 'react'
import {
  ArrowRight,
  ShieldCheck,
  BookOpen,
  Download,
  FileText,
  HardDrive,
  RotateCcw,
  Check,
  Keyboard,
  Lightbulb,
  Plus,
  History,
  Trash2,
} from 'lucide-react'
import { useWorkspace, collectionActions, type Overlay } from './context'
import { BookDetails, ShelfForm } from './library/Organizers'
import { MarkdownTransfer } from './MarkdownTransfer'
import { Body } from './Notes'
import { PassagePicker } from './zettel/Extract'
import { NoteActions } from './zettel/NoteActions'
import { download } from './utils'
import { inspectExamples } from './seed'
import science from '../docs/science.md?raw'
import guide from '../docs/try-lumen.md?raw'

const StoragePanel = lazy(() => import('./storage/StoragePanel'))
function AppearanceSetting() {
  const current = useSyncExternalStore(watchAppearance, getAppearance)
  return (
    <section className="stack">
      <h3>Appearance</h3>
      <div className="appearance-control" role="group" aria-label="Appearance">
        {appearances.map(({ id, name, icon: Icon }) => (
          <button
            key={id}
            type="button"
            data-swatch={id}
            onClick={() => chooseAppearance(id)}
            aria-pressed={id === current}
          >
            <span aria-hidden="true">
              <Icon size={18} />
            </span>
            {name}
            {id === current && <Check aria-hidden="true" size={14} />}
          </button>
        ))}
      </div>
      <small className="muted">
        Reader pages follow this choice on Auto. Set a separate page color in the reader.
      </small>
    </section>
  )
}

function LastBackupCheck() {
  const { store } = useWorkspace()
  const [check, setCheck] = useState<{ at: number; changed: boolean }>()
  useEffect(() => {
    let request = 0
    async function refresh() {
      const id = ++request
      const latest = await store.lastBackupCheck().catch(() => undefined)
      if (request === id) setCheck(latest)
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => {
      request++
      window.removeEventListener('focus', refresh)
    }
  }, [store])
  if (!check) return null
  return (
    <p className="last-check">
      <ShieldCheck size={16} aria-hidden="true" />
      <span>
        Last exact backup match · {new Date(check.at).toLocaleString()}
        {check.changed && <strong> Library changed since this check.</strong>}
      </span>
    </p>
  )
}

function count(value: number, name: string, plural = name + 's') {
  return value + ' ' + (value === 1 ? name : plural)
}

function Settings() {
  const { data, updateExamples, show, store, restoreBackup, startFresh } = useWorkspace()
  const counts = useMemo(() => noteCounts(data), [data.notes, data.highlights])
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const live = useRef(true)
  useEffect(
    () => () => {
      live.current = false
    },
    [],
  )
  const [review, setReview] = useState<Awaited<ReturnType<typeof inspectExamples>>>()
  useEffect(() => {
    let cancelled = false
    void inspectExamples(data, store.getBlob).then((next) => {
      if (!cancelled) setReview(next)
    })
    return () => {
      cancelled = true
    }
  }, [data, store])
  const [proposal, setProposal] = useState<Replacement>()
  const [recover, setRecover] = useState(false)
  const saveState = store.snapshot().status
  const unsaved = saveState === 'conflict' || saveState === 'failed'
  async function backup(recovery = false) {
    setBusy(true)
    setStatus('Gathering your books…')
    setRecover(false)
    try {
      const { exportBackup, recoveryBackup } = await import('./backup')
      let memoryOnly = false
      const file = await store.prepareBackup(
        data,
        () => {
          if (recovery) return recoveryBackup(data, store.getBlob)
          return exportBackup(data, store.getBlob, (fraction) =>
            setStatus('Preparing backup · ' + Math.floor(100 * fraction) + '%'),
          )
        },
        recovery
          ? (read) => {
              memoryOnly = true
              return recoveryBackup(data, read)
            }
          : undefined,
      )
      if (!file) {
        setStatus(
          !trial && store.snapshot().status === 'saved'
            ? 'The library changed. Reload this tab, then export again.'
            : 'The library changed. Keep this tab open and try exporting again.',
        )
        return
      }
      if (memoryOnly) {
        download(file, 'Lumen-tab-recovery.lumen')
        setStatus('Recovery copy prepared. Books and diagrams stored only on disk were left out.')
        return
      }
      const name = recovery ? 'recovery' : new Date().toISOString().slice(0, 10)
      download(file, 'Lumen-' + name + (proposal && !recovery ? '-before-restore' : '') + '.lumen')
      setStatus(
        recovery
          ? 'Recovery copy prepared. Unavailable files were left out.'
          : 'Backup prepared. Check that the file finished downloading and keep it somewhere safe.',
      )
    } catch (e) {
      if (recovery) {
        download(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'Lumen-raw-data.json')
        setStatus('Raw JSON prepared for manual recovery. Only .lumen files can be restored here.')
        return
      }
      setRecover(true)
      setStatus(e instanceof Error ? e.message : 'Backup failed.')
    } finally {
      setBusy(false)
    }
  }
  async function restore(file?: File) {
    if (!file) return
    setBusy(true)
    setStatus('')
    try {
      const { parseBackup } = await import('./backup')
      const next = await parseBackup(file, (fraction) =>
        setStatus('Checking backup · ' + Math.floor(100 * fraction) + '%'),
      )
      if (!live.current) return
      // Pin the exact revision shown here. A second window can change
      // storage between selecting a file and confirming the replacement.
      setStatus('')
      setRecover(false)
      const adapted = separateMapSources(next.data)
      setProposal({
        name: file.name,
        bytes: file.size,
        before: data,
        incoming: adapted.data,
        moved: adapted.moved,
        apply: () => restoreBackup({ ...next, data: adapted.data }),
      })
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Restore failed.')
    } finally {
      if (input.current) input.current.value = ''
      setBusy(false)
    }
  }
  if (proposal) {
    return (
      <RestorePreview
        proposal={proposal}
        busy={busy}
        status={status}
        recover={recover}
        backup={backup}
      />
    )
  }
  const checked = review?.source === data ? review : undefined
  const samples = checked?.removing
  function sampleChange() {
    if (!checked) return
    show({
      kind: 'confirm',
      title: samples ? 'Remove example library?' : 'Add example library?',
      description: checked.description,
      label: samples ? 'Remove examples' : 'Add examples',
      action: () => updateExamples(checked.apply()),
    })
  }
  return (
    <div className="settings stack">
      <h2>Settings</h2>
      <AppearanceSetting />
      {!trial && <Opening />}
      <PlanSetting />
      {canConnect() && <CodexSetting />}
      <div className="stack">
        <h3 className="row">
          <HardDrive size={18} />
          {trial ? 'Temporary library' : 'Local library'}
        </h3>
        <p>
          {count(data.books.length, 'book')} · {count(counts.Notes, 'note')} ·{' '}
          {count(data.cards.length, 'flashcard')} · {count(data.logs.length, 'review')}
        </p>
        {!!counts.Notes && (
          <small className="muted">
            {count(counts['Main notes'], 'main note')} ·{' '}
            {count(counts['Fleeting notes'], 'fleeting note')} ·{' '}
            {count(counts['Reference notes'], 'reference note')}
            {counts['Reference notes'] > 0 &&
              ' (' + count(counts['Reference entries'], 'entry', 'entries') + ')'}
          </small>
        )}
        {!trial && saveState === 'saved' && <LastBackupCheck />}
        {trial ? (
          <p>
            Closing or reloading this file clears your work. Save your drafts and export a backup before
            leaving. Restore the file in Lumen’s portable edition for everyday use.
          </p>
        ) : unsaved ? (
          <p className="danger-text">
            This copy includes unsaved work from this tab. Another tab may have replaced books or
            diagrams. Check the files before relying on this copy and back up the saved library too.
          </p>
        ) : (
          <p className="muted">
            Saved in this browser profile at{' '}
            <strong>
              <bdi>{location.origin}</bdi>
            </strong>
            . Use this address and profile each time. Export a backup before switching devices or
            clearing site data.
          </p>
        )}
        <p className="muted">
          Backups are unencrypted. They include your books, saved responses, recent note history and
          deleted reference entries. Unfinished drafts stay in this tab.
        </p>
        <BackupDrafts />
        <div className="row wrap">
          <button
            disabled={busy || saveState === 'saving'}
            className="btn primary"
            onClick={() => backup()}
          >
            <Download size={16} />
            Export backup
          </button>
          <button
            className="btn"
            disabled={busy || saveState !== 'saved'}
            onClick={() => input.current?.click()}
          >
            <RotateCcw size={16} />
            Restore backup
          </button>
          <input
            type="file"
            hidden
            ref={input}
            aria-label="Backup file"
            accept=".lumen"
            onChange={(e) => restore(e.target.files?.[0])}
          />
        </div>
        {status && <p role="status">{status}</p>}
        {recover && (
          <div className="stack">
            <p>
              Recover notes, highlights, flashcards, schedules and any readable files. Missing books and
              diagrams will be left out.
            </p>
            <button className="btn" onClick={() => backup(true)}>
              Download recovery copy
            </button>
          </div>
        )}
        <button className="inline-action" onClick={() => show({ kind: 'storage' })}>
          <ShieldCheck size={16} /> {trial ? 'Verify backup' : 'Verify backup and check storage'}{' '}
          <ArrowRight size={14} />
        </button>
        <button className="inline-action" onClick={() => show({ kind: 'markdown' })}>
          <FileText size={16} />
          Import or export Markdown <ArrowRight size={14} />
        </button>
        <button className="inline-action" onClick={() => show({ kind: 'history' })}>
          <History size={16} /> Note history <ArrowRight size={14} />
        </button>
      </div>
      {trial ? (
        <a href={assetUrl('/licenses.txt')} download="Lumen-notices.txt">
          Download third-party notices
        </a>
      ) : (
        <Offline />
      )}
      <div className="stack">
        <h3>Example library</h3>
        <p className="muted">
          The three Lumen Editions guides include linked main notes, flashcards and a Studio board.
          Initial reading positions and note dates are examples. Review history starts empty.
        </p>
        {checked?.notice && <p role="status">{checked.notice}</p>}
        <button className="btn" onClick={sampleChange} disabled={!checked || busy}>
          {checked && (samples ? <Trash2 size={16} /> : <Plus size={16} />)}
          {!checked ? 'Checking examples…' : samples ? 'Remove examples' : 'Add examples'}
        </button>
      </div>
      <button className="inline-action" onClick={() => show({ kind: 'guide' })}>
        <BookOpen size={17} />
        Ten-minute guide <ArrowRight size={15} />
      </button>
      <button className="inline-action" onClick={() => show({ kind: 'science' })}>
        <Lightbulb size={17} />
        Learning science and references <ArrowRight size={15} />
      </button>
      <button className="inline-action" onClick={() => show({ kind: 'help' })}>
        <Keyboard size={17} />
        Keyboard shortcuts <ArrowRight size={15} />
      </button>
      {!trial && (
        <details className="fresh-library">
          <summary>Start fresh</summary>
          <p className="muted">
            Create an empty library in this browser. This removes your books, notes, flashcards, study
            history, maps and this tab’s drafts. Keep a backup first if you need one.
          </p>
          <button
            className="btn"
            disabled={busy || saveState !== 'saved'}
            onClick={() =>
              show({
                kind: 'confirm',
                title: 'Start with an empty library?',
                description:
                  'This permanently removes all study material in this local library, including deleted reference entries and unfinished drafts in this tab. Your appearance, study preferences and Codex sign-in stay as they are. You’ll need a backup to restore your work.',
                label: 'Erase library and start fresh',
                action: startFresh,
              })
            }
          >
            <Trash2 size={15} /> Clear local library…
          </button>
        </details>
      )}
      <small className="muted">Lumen {import.meta.env.LUMEN_VERSION} · Local library</small>
    </div>
  )
}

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
        return <Settings />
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
