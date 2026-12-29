import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CircleCheck, FolderOpen, HardDrive, ShieldCheck } from 'lucide-react'
import { useWorkspace } from '../context'
import { estimateBackup, type BackupEstimate } from '../backup'
import { compareBackup, inspectBackup, inventory, type Match } from './verify'
import { fileSize } from './files'
import './storage.css'

const results: Record<Match, string> = {
  identical: 'Exact match. This file is byte for byte the same as a new backup of this library.',
  different: 'The files differ. Content, record order, or backup format may have changed since export.',
  changed:
    'The library changed or is still saving. Finish your edits and reopen this panel before comparing.',
}

function LocalStorage() {
  const { data, store } = useWorkspace()
  const [estimate, setEstimate] = useState<BackupEstimate>()
  const [usage, setUsage] = useState<StorageEstimate>()
  const [persistent, setPersistent] = useState<boolean>()
  const [answer, report] = useState('')
  const [asking, ask] = useState(false)
  useEffect(() => {
    let current = true
    estimateBackup(data).then((v) => {
      if (current) setEstimate(v)
    })
    navigator.storage
      ?.estimate?.()
      .then((v) => {
        if (current) setUsage(v)
      })
      .catch(() => {})
    navigator.storage
      ?.persisted?.()
      .then((v) => {
        if (current) setPersistent(v)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [data])
  async function request() {
    ask(true)
    try {
      const ok = await navigator.storage.persist()
      setPersistent(ok)
      report(
        ok
          ? 'Persistent storage is on.'
          : 'Your browser didn’t grant persistence. Keep a private backup.',
      )
    } catch {
      report('This browser can’t request persistence here.')
    } finally {
      ask(false)
    }
  }
  return (
    <section className="storage-stats stack">
      <h3 className="row">
        <HardDrive size={16} />
        In this browser
      </h3>
      {usage?.usage !== undefined && (
        <div>
          <strong>{fileSize(usage.usage)}</strong>
          {usage.quota ? ' of about ' + fileSize(usage.quota) : ''} used by this site, including offline
          files.
        </div>
      )}
      {!estimate ? (
        <p role="status">Checking library size…</p>
      ) : estimate.error ? (
        <p role="alert">{estimate.error}</p>
      ) : (
        <>
          <p>
            <strong>{fileSize(estimate.bytes)}</strong> of an estimated {fileSize(estimate.limit)}{' '}
            metadata limit, excluding the contents of {estimate.files} attached{' '}
            {estimate.files === 1 ? 'file' : 'files'}.
          </p>
          {estimate.pressure >= 0.75 && (
            <p role="alert">
              Your library is close to a backup limit for entries or size. Make a backup before importing
              more.
            </p>
          )}
        </>
      )}
      {persistent === true && !answer && <p>Persistent storage is on.</p>}
      {persistent === false && typeof navigator.storage?.persist === 'function' && (
        <button className="inline-action" disabled={asking} onClick={request}>
          <ShieldCheck size={16} />
          Request persistent storage
        </button>
      )}
      {answer && <p role="status">{answer}</p>}
      <p className="muted">
        Persistence reduces the chance of automatic removal. Clearing site data still erases the library.
        Keep backups outside this browser.
      </p>
      <small className="muted">
        Lumen {import.meta.env.LUMEN_VERSION} ·{' '}
        {store.nativeBookFiles ? 'Native file storage' : 'Buffered file storage'}
      </small>
    </section>
  )
}

type Report = Awaited<ReturnType<typeof inspectBackup>>
export default function StoragePanel() {
  const { show, data, store } = useWorkspace()
  const input = useRef<HTMLInputElement>(null)
  const task = useRef<AbortController | null>(null)
  const [progress, update] = useState('')
  const [error, setError] = useState('')
  const [verified, setVerified] = useState<{ file: File; info: Report }>()
  const [match, setMatch] = useState<Match>()
  useEffect(() => () => task.current?.abort(), [])
  async function run(file: File, compare = false) {
    task.current?.abort()
    const controller = new AbortController()
    task.current = controller
    const { signal } = controller
    const message = compare ? 'Building a comparison' : 'Checking the backup'
    setError('')
    setMatch(undefined)
    if (!compare) setVerified(undefined)
    update(message + '…')
    function progress(n: number) {
      signal.throwIfAborted()
      update(
        n >= 1
          ? compare
            ? 'Comparing bytes…'
            : 'Checking records and files…'
          : message + ' · ' + Math.floor(n * 100) + '%',
      )
    }
    try {
      if (compare) {
        const result = await compareBackup(file, data, store, signal, progress)
        if (!signal.aborted) setMatch(result)
      } else {
        const info = await inspectBackup(file, progress)
        if (!signal.aborted) setVerified({ file, info })
      }
    } catch (err) {
      if (!signal.aborted)
        setError(
          err instanceof Error ? err.message : 'Couldn’t read this file. Your library is unchanged.',
        )
    } finally {
      if (task.current === controller) {
        task.current = null
        update('')
      }
    }
  }
  const local = inventory(data)
  return (
    <div className="storage-panel stack">
      <button className="inline-action" onClick={() => show({ kind: 'settings' })}>
        <ArrowLeft size={15} />
        Settings
      </button>
      <div className="stack storage-title">
        <h2>Verify a backup</h2>
        <p>Check a trusted .lumen file on this device. Nothing is imported or replaced.</p>
      </div>
      <div className="row wrap">
        <input
          type="file"
          accept=".lumen"
          hidden
          ref={input}
          aria-label="File to verify"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void run(file)
            e.target.value = ''
          }}
        />
        <button
          className="btn primary"
          data-initial-focus
          disabled={!!progress}
          onClick={() => input.current?.click()}
        >
          <FolderOpen size={16} />
          Choose backup
        </button>
        {progress && (
          <button
            className="btn"
            onClick={() => {
              task.current?.abort()
              task.current = null
              update('')
            }}
          >
            Cancel check
          </button>
        )}
      </div>
      {progress && <p role="status">{progress}</p>}
      {error && <p role="alert">{error}</p>}
      {verified && (
        <section className="stack inspected-file">
          <h3 className="row">
            <CircleCheck size={17} />
            {verified.info.version === 1 ? 'Readable legacy backup' : 'Backup checks passed'}
          </h3>
          <p>
            {verified.file.name} · {fileSize(verified.file.size)} · Format {verified.info.version}
          </p>
          <p>
            {verified.info.files} attached {verified.info.files === 1 ? 'file' : 'files'}.{' '}
            {verified.info.version === 1
              ? 'This format has no checksum.'
              : 'File checksum and library structure verified.'}
          </p>
          <table aria-label="Library and backup contents">
            <thead>
              <tr>
                <th scope="col">Records</th>
                <th scope="col">This tab</th>
                <th scope="col">Backup</th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(local) as (keyof typeof local)[]).map((label) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{local[label]}</td>
                  <td>{verified.info.counts[label]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(verified.info.forecast || verified.info.comparison) && (
            <small>
              Also includes{' '}
              {[
                verified.info.forecast && 'one-day check data',
                verified.info.comparison && 'a study comparison',
              ]
                .filter(Boolean)
                .join(' and ')}
              .
            </small>
          )}
          <button
            className="btn"
            disabled={!!progress || store.snapshot().status !== 'saved'}
            onClick={() => void run(verified.file, true)}
          >
            Compare with library
          </button>
          {match ? (
            <p role="status">{results[match]}</p>
          ) : (
            <small>Equal counts can hide edits. Compare all bytes, including books and diagrams.</small>
          )}
        </section>
      )}
      <LocalStorage />
    </div>
  )
}
