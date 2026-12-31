import { separateMapSources } from '../maps/legacy'
import { RestorePreview, type Replacement } from '../storage/RestorePreview'
import { noteCounts } from '../storage/inventory'
import { BackupDrafts } from '../storage/BackupDrafts'
import { trial, assetUrl } from '../edition'
import { Opening } from '../navigation/Opening'
import { PlanSetting } from '../ReviewPlan'
import { appearances, chooseAppearance, getAppearance, watchAppearance } from '../appearance'
import { Offline } from '../Offline'
import { CodexSetting } from '../assistant/CodexSetting'
import { useMemo, useSyncExternalStore, useState, useEffect, useRef } from 'react'
import { useWorkspace } from '../context'
import { download } from '../utils'
import { inspectExamples } from '../seed'
import { AppUpdates } from './AppUpdates'
import { SettingsLayout, type SettingsSection } from './SettingsLayout'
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

export function Settings({ initial }: { initial?: SettingsSection }) {
  const { data, updateExamples, show, store, restoreBackup, startFresh } = useWorkspace()
  const counts = useMemo(() => noteCounts(data), [data.notes, data.highlights])
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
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
      const { exportBackup, recoveryBackup } = await import('../backup')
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
      const { parseBackup } = await import('../backup')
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
    <SettingsLayout initial={initial ?? (unsaved || trial ? 'backups' : undefined)}>
      {{
        general: (
          <>
            <AppearanceSetting />
            {!trial && <Opening />}
            <PlanSetting />
            <CodexSetting />
          </>
        ),
        backups: (
          <div className="stack">
            <h3 className="row">
              <HardDrive size={18} />
              {trial ? 'Temporary library' : 'Local library'}
            </h3>
            <p>
              {count(data.books.length, 'book')} · {count(counts.Notes, 'note')} ·{' '}
              {count(data.cards.length, 'flashcard')} · {count(data.logs.length, 'review')}
            </p>
            {trial ? (
              <p>
                Closing or reloading this file clears your work. Save your drafts and export a backup
                before leaving. Restore the file in Lumen’s portable edition for everyday use.
              </p>
            ) : unsaved ? (
              <p className="danger-text">
                This copy includes unsaved work from this tab. Another tab may have replaced books or
                diagrams. Check the files before relying on this copy and back up the saved library too.
              </p>
            ) : null}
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
                  Recover notes, highlights, flashcards, schedules and any readable files. Missing books
                  and diagrams will be left out.
                </p>
                <button className="btn" onClick={() => backup(true)}>
                  Download recovery copy
                </button>
              </div>
            )}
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
            {!trial && !unsaved && (
              <p className="muted">
                Saved in this browser profile at{' '}
                <strong>
                  <bdi>{location.origin}</bdi>
                </strong>
                . Use this address and profile each time. Export a backup before switching devices or
                clearing site data.
              </p>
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
            {!trial && (
              <details className="fresh-library">
                <summary>Start fresh</summary>
                <p className="muted">
                  Create an empty library in this browser. This removes your books, notes, flashcards,
                  study history, maps and this tab’s drafts. Keep a backup first if you need one.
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
          </div>
        ),
        updates: !trial && <AppUpdates busy={busy} status={status} backup={() => backup()} />,
        offline: !trial &&
          import.meta.env.PROD &&
          'serviceWorker' in navigator &&
          'caches' in window && <Offline />,
        examples: (
          <div className="stack">
            <h3>Example library</h3>
            <p className="muted">
              The three Lumen Editions guides include linked notes, flashcards and a Studio board.
              Initial reading positions and note dates are examples. Review history starts empty.
            </p>
            {samples && (
              <p>
                Use <strong>New</strong> to add your own books and notes. Removing examples keeps your
                own work and any examples you edited.
              </p>
            )}
            {checked?.notice && <p role="status">{checked.notice}</p>}
            <button
              className="btn"
              onClick={sampleChange}
              disabled={!checked || busy || saveState !== 'saved'}
            >
              {checked && (samples ? <Trash2 size={16} /> : <Plus size={16} />)}
              {!checked ? 'Checking examples…' : samples ? 'Remove examples' : 'Add examples'}
            </button>
          </div>
        ),
        help: (
          <>
            <h3>Help and resources</h3>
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

            {trial && (
              <a href={assetUrl('/licenses.txt')} download="Lumen-notices.txt">
                Download third-party notices
              </a>
            )}
          </>
        ),
      }}
    </SettingsLayout>
  )
}
