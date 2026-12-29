import { Opening } from './navigation/Opening'
import { TimerPanel } from './FocusClock'
import { ReviewPlan, PlanSetting } from './ReviewPlan'
import MapCard from './mapStudy/MapCard'
import EditGuard from './EditGuard'
import { DescribeLink } from './DescribeLink'
import BookNotebook from './reader/BookNotebook'
import BoardDialogs from './studio/BoardDialogs'
import ImportBook from './library/ImportBook'
import MapRecall from './MapRecall'
import NoteHistory from './NoteHistory'
import { chooseAppearance, getAppearance, watchAppearance } from './appearance'
import { Connection } from './Connection'
import { hold, discard, isDraftHeld, transientOnly, reopenDraft, finishDraft } from './drafts'
import { uid } from './utils'
import { Offline } from './Offline'
import {
  useSyncExternalStore,
  useCallback,
  useState,
  useEffect,
  useRef,
  useLayoutEffect,
  type ReactNode,
} from 'react'
import {
  ArrowRight,
  BookOpen,
  Download,
  FileText,
  HardDrive,
  X,
  RotateCcw,
  Moon,
  Sun,
  Monitor,
  Keyboard,
  Lightbulb,
  Plus,
  History,
  Trash2,
} from 'lucide-react'
import { useWorkspace, replace, collectionActions, type Overlay } from './context'
import { BookDetails, ShelfForm } from './library/Organizers'
import { MarkdownTransfer } from './MarkdownTransfer'
import { decodeFigure } from './figures'
import CardForm from './recall/CardForm'
import { NoteForm, Body } from './Notes'
import { PassagePicker } from './zettel/Extract'
import { download } from './utils'
import { hasExamples } from './seed'
import science from '../docs/science.md?raw'
import guide from '../docs/try-lumen.md?raw'
import './dialogs.css'

function AppearanceSetting() {
  const current = useSyncExternalStore(watchAppearance, getAppearance)
  return (
    <section className="stack">
      <h3>Appearance</h3>
      <div className="appearance-control" role="group" aria-label="Appearance">
        {(
          [
            ['day', 'Day', Sun],
            ['night', 'Night', Moon],
            ['system', 'System', Monitor],
          ] as const
        ).map(([value, name, Icon]) => (
          <button
            key={value}
            type="button"
            onClick={() => chooseAppearance(value)}
            aria-pressed={value === current}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      <small className="muted">Change the page color separately in the reader’s display settings.</small>
    </section>
  )
}

function Settings() {
  const { data, updateExamples, show, store, restoreBackup } = useWorkspace()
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
          store.snapshot().status === 'saved'
            ? 'The library changed. Reload this tab, then export again.'
            : 'The library changed. Keep this tab open and try exporting again.',
        )
        return
      }
      if (memoryOnly) {
        download(file, 'Lumen-tab-recovery.lumen')
        setStatus('Recovered this tab’s work. Books and diagrams stored only on disk were left out.')
        return
      }
      const name = recovery ? 'recovery' : new Date().toISOString().slice(0, 10)
      download(file, 'Lumen-' + name + '.lumen')
      setStatus(
        recovery
          ? 'Recovery copy prepared. Unavailable files were left out.'
          : 'Backup prepared. Keep the downloaded file somewhere safe.',
      )
    } catch (e) {
      if (recovery) {
        download(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'Lumen-raw-data.json')
        setStatus('Downloaded raw JSON for manual recovery. This is not a restorable backup.')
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
      show({
        kind: 'confirm',
        title: 'Restore backup?',
        description:
          'Replace the library in this browser with ' +
          next.data.books.length +
          ' books, ' +
          next.data.notes.length +
          ' notes and ' +
          next.data.cards.length +
          ' cards from this backup?' +
          (next.data.comparison
            ? ' This also restores the saved study comparison.'
            : data.comparison
              ? ' This backup has no study comparison, so your current comparison will be removed.'
              : '') +
          ' Export your current library first if you want to keep it. Unfinished note and card edits will remain as separate drafts in this tab.' +
          (!store.nativeBookFiles && file.size > 128 * 1024 ** 2
            ? ' This browser needs extra memory to restore a large collection. For best results, use a regular browser window with enough free storage.'
            : ''),
        label: 'Restore backup',
        action: () => restoreBackup(next),
      })
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Restore failed.')
    } finally {
      if (input.current) input.current.value = ''
      setBusy(false)
    }
  }
  const samples = hasExamples(data)
  function sampleChange() {
    show({
      kind: 'confirm',
      title: samples ? 'Remove example library?' : 'Add example library?',
      description: samples
        ? 'This removes the starter books, highlights inside them, starter notes, the sample board, cards and their history, including your edits to those examples. Your own notes, books and cards stay.' +
          (data.flow?.noteId?.startsWith('idea-') && data.flow.step < 4
            ? ' This also ends the open Flow session and removes its response.'
            : '')
        : 'Add three illustrated guides, 15 notes, 12 cards and a Studio board to your library.',
      label: samples ? 'Remove examples' : 'Add examples',
      action: updateExamples,
    })
  }
  return (
    <div className="settings stack">
      <h2>Settings</h2>
      <AppearanceSetting />
      <Opening />
      <PlanSetting />
      <div className="stack">
        <h3 className="row">
          <HardDrive size={18} />
          Local library
        </h3>
        <p>
          {data.books.length} books · {data.notes.length} notes · {data.cards.length} cards ·{' '}
          {data.logs.length} reviews
        </p>
        {unsaved ? (
          <p className="danger-text">
            This copy includes unsaved work from this tab. Another tab may have replaced books or
            diagrams. Check the files before relying on this copy and back up the saved library too.
          </p>
        ) : (
          <p className="muted">
            Saved in this browser on this site. Clearing site data or changing devices can leave your
            library behind. Export regularly to keep a copy of your books and study history.
          </p>
        )}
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
              Recover notes, highlights, cards, schedules and any readable files. Missing books and
              diagrams will be left out.
            </p>
            <button className="btn" onClick={() => backup(true)}>
              Download recovery copy
            </button>
          </div>
        )}
        <button className="inline-action" onClick={() => show({ kind: 'markdown' })}>
          <FileText size={16} />
          Import or export Markdown <ArrowRight size={14} />
        </button>
        <button className="inline-action" onClick={() => show({ kind: 'history' })}>
          <History size={16} /> Note history <ArrowRight size={14} />
        </button>
      </div>
      <Offline />
      <div className="stack">
        <h3>Example library</h3>
        <p className="muted">
          The three Lumen Editions guides include linked notes, cards and a Studio board. Initial reading
          positions and note dates are examples. Review history starts empty.
        </p>
        <button className="btn" onClick={sampleChange}>
          {samples ? <Trash2 size={16} /> : <Plus size={16} />}
          {samples ? 'Remove examples' : 'Add examples'}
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
    </div>
  )
}

export default function Dialogs({ overlay }: { overlay: Overlay }) {
  const { data, show, write, toast, store, page } = useWorkspace()
  const [o] = useState(() => reopenDraft(overlay, data))
  const close = () => show(null)
  const ref = useRef<HTMLDialogElement>(null)
  const [key] = useState(
    () => ('resume' in o && o.resume) || ('draft' in o ? o.kind + '-' + (o.draft.id ?? uid()) : ''),
  )
  const finish = (savedId?: string) => {
    if (savedId && (o.kind === 'note' || o.kind === 'card')) {
      const kind = o.kind
      const offer = !o.draft.id && page !== 'review'
      finishDraft(store, key, () =>
        toast(kind === 'note' ? 'Note saved' : 'Card saved', offer ? { kind, id: savedId } : undefined),
      )
    } else discard(key)
    close()
  }
  const editGuard = useRef<{ cancel: () => void }>(null)
  const dismiss = () => {
    if (store.snapshot().status === 'restoring') return
    if (editGuard.current) return editGuard.current.cancel()
    if (key && isDraftHeld(key))
      toast(
        transientOnly()
          ? 'Draft kept until reload. Reopen from New.'
          : 'Draft kept in this tab. Reopen from New.',
      )
    close()
  }
  const holdNote = useCallback(
    (draft: Partial<import('./types').Note>) => {
      const original = draft.id ? data.notes.find((n) => n.id === draft.id) : undefined
      hold({ key, kind: 'note', draft, baseLinks: original?.links }, original)
    },
    [key],
  )
  const holdCard = useCallback(
    (draft: import('./recall/types').CardDraft) =>
      hold(
        { key, kind: 'card', draft },
        draft.id ? data.cards.find((c) => c.id === draft.id) : undefined,
      ),
    [key],
  )
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    const target =
      el.querySelector<HTMLInputElement>('[data-initial-focus]') ??
      el.querySelector<HTMLInputElement>('input:not([type=file]),textarea')
    if (target) target.focus()
    return () => el.close()
  }, [])
  function body(): ReactNode {
    switch (o.kind) {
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
            <DescribeLink from={o.from} to={o.to} directed={o.directed} />
          </EditGuard>
        )
      case 'extract':
        return <PassagePicker id={o.id} />
      case 'note':
        return (
          <NoteForm draft={o.draft} extraction={o.extraction} onDraft={holdNote} onFinish={finish} />
        )
      case 'bookDetails':
        return <BookDetails id={o.id} />
      case 'shelf':
        return <ShelfForm previous={o.name} onSave={o.onSave} />
      case 'bookNotebook':
        return <BookNotebook id={o.id} />
      case 'history':
        return <NoteHistory id={o.id} />
      case 'recallMap':
        return <MapRecall id={o.id} />
      case 'connection':
        return <Connection left={o.left} right={o.right} />
      case 'card':
        return (
          <CardForm
            draft={o.draft}
            {...data}
            onDraft={holdCard}
            getBlob={store.getBlob}
            onSave={(c, imageData) => {
              const files =
                c.figure && imageData ? { [c.figure.id]: decodeFigure(imageData) } : undefined
              write((d) => ({ ...d, cards: replace(d.cards, c) }), files)
              finish(c.id)
            }}
            onClose={() => finish()}
          />
        )
      case 'markdown':
        return <MarkdownTransfer />
      case 'restoreFailure':
        if (o.operation !== 'backup')
          return (
            <div className="stack">
              <h2>{collectionActions[o.operation].failed}</h2>
              <p role="alert">
                {o.changed
                  ? 'The library changed or another save is in progress. Check the latest changes and try again.'
                  : 'The browser could not save the changes. Your previous library is intact. Check available storage and try again.'}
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
                ? 'The library changed while this backup was open. Check the latest changes before restoring again.'
                : 'The browser could not save the replacement. Your previous library and drafts are unchanged. Check available storage and try again.'}
            </p>
            <div className="modal-actions">
              <button
                data-initial-focus
                className="btn primary"
                onClick={() => show({ kind: 'settings' })}
              >
                Back to settings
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
    <dialog
      ref={ref}
      aria-label={o.kind === 'timer' ? 'Focus timer' : o.kind}
      className={'modal modal-' + o.kind}
      onKeyDown={(e) => {
        // A repeated native cancel can become noncancelable while a
        // nested confirmation keeps the board editor open.
        if (!editGuard.current || e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing)
          return
        e.preventDefault()
        if (!e.repeat) dismiss()
      }}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !['note', 'card'].includes(o.kind)) dismiss()
      }}
    >
      <div className="modal-inner">
        <button className="icon-btn dismiss" title="Close" aria-label="Close" onClick={dismiss}>
          <X size={19} />
        </button>
        {'resume' in o && o.resume && o.draft.id && (
          <p className="resume-message">Resumed your unfinished edit. Cancel discards it.</p>
        )}
        {body()}
      </div>
    </dialog>
  )
}
