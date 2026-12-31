import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowDownToLine, CircleCheck, Download, RefreshCw, RotateCw } from 'lucide-react'
import { useWorkspace } from '../context'
import { draftCount, watchDraftCount } from '../drafts'
import { fileSize } from '../storage/files'
import { refreshOffline } from './refreshOffline'
import { appVersion, messages, updateRequest, type Offer, type Update } from './updateClient'

type Props = { busy: boolean; status: string; backup: () => void }
type Activity = 'status' | 'check' | 'install' | 'reload'
const progress = {
  status: 'Connecting to the local launcher…',
  check: 'Checking GitHub for updates…',
  install: 'Downloading and verifying the update…',
  reload: 'Checking the new version and refreshing offline files… Close Settings to cancel the reload.',
}

function updateMessage(result: Update) {
  if (result.state === 'available') {
    const action = result.release === appVersion ? 'can be restored on this device' : 'is available'
    return 'Lumen ' + result.release + ' ' + action + ' · ' + fileSize(result.size)
  }
  if (result.state === 'installed')
    return 'Lumen ' + result.version + ' is installed. Reload when you’re ready.'
  if (result.state === 'older' && result.recovered)
    return 'This tab is newer than the local files. Keep it open and check for a compatible replacement.'
  return messages[result.state]
}

export function AppUpdates({ busy, status, backup }: Props) {
  const { store, page } = useWorkspace()
  const drafts = useSyncExternalStore(watchDraftCount, draftCount)
  const [result, setResult] = useState<Update>()
  const [activity, setActivity] = useState<Activity | undefined>('status')
  const [notice, setNotice] = useState('')
  const [requestedBackup, requestBackup] = useState(false)
  const request = useRef(0)
  const revision = store.snapshot()
  const block =
    revision.disconnected || revision.status === 'failed' || revision.status === 'conflict'
      ? 'Resolve the save warning and back up your work before updating.'
      : busy || revision.status !== 'saved'
        ? 'Wait for your library to finish saving or exporting.'
        : drafts
          ? 'Open New and finish or discard the unfinished drafts in this tab before updating.'
          : page === 'review'
            ? 'Finish or leave this review before updating.'
            : ''
  const blocked = useRef(!!block)
  useLayoutEffect(() => {
    blocked.current = !!block
  }, [block])
  const run = useCallback(async (action: 'status' | 'check' | Offer) => {
    const id = ++request.current
    setActivity(typeof action === 'object' ? 'install' : action)
    setNotice('')
    const next = await updateRequest(action)
    if (id !== request.current) return
    setResult(next)
    setActivity(undefined)
  }, [])
  // Invalidate pending work synchronously when Settings closes. A
  // response in the next microtask must never reload a resumed workspace.
  useLayoutEffect(() => {
    void run('status')
    return () => {
      request.current++
    }
  }, [run])
  useEffect(() => {
    if (result?.state !== 'busy') return
    const timer = setTimeout(() => void run('status'), 2000)
    return () => clearTimeout(timer)
  }, [result, run])

  function safe() {
    const snapshot = store.snapshot()
    return !blocked.current && !draftCount() && snapshot.status === 'saved' && !snapshot.disconnected
  }
  async function reload() {
    if (!safe() || result?.state !== 'installed') return
    const id = ++request.current
    const stillSafe = () => id === request.current && safe()
    setActivity('reload')
    setNotice('')
    try {
      const fresh = await updateRequest('status')
      if (id !== request.current) return
      if (fresh.state !== 'installed' || fresh.build !== result.build) {
        setResult(fresh)
        return
      }
      const refreshed = await refreshOffline(fresh.build, stillSafe)
      if (id !== request.current) return
      if (refreshed === 'other-tabs') {
        setNotice('Close the other Lumen tabs and app windows, then try reloading here.')
        return
      }
      if (refreshed !== 'ready' || !stillSafe()) return
      // The launcher might have stopped while the offline files were
      // preparing. Preserve the running page until it can be reopened.
      const latest = await updateRequest('status')
      if (!stillSafe()) return
      if (latest.state === 'installed' && latest.build === fresh.build) location.reload()
      else setResult(latest)
    } catch {
      if (id === request.current)
        setNotice(
          'Couldn’t refresh your offline copy. Keep the launcher running, check offline access and try again. Your library is unchanged.',
        )
    } finally {
      if (id === request.current) setActivity(undefined)
    }
  }

  const offer = result?.state === 'available' ? result : null
  const installed = result?.state === 'installed'
  const actionRequired = offer || installed
  const retry = result?.state === 'disconnected' || (result?.state === 'older' && !result.recovered)
  return (
    <section className="stack app-updates" aria-label="Lumen updates">
      <div className="between">
        <h3 className="row">
          <RefreshCw size={17} />
          App updates
        </h3>
        <span className="update-version">Version {appVersion}</span>
      </div>
      {result?.recovered && (
        <p role="alert">
          The launcher skipped an incomplete update. Your library is still in this browser.
        </p>
      )}
      <p className="update-message" role="status">
        {activity || result?.state === 'busy' ? (
          <RefreshCw className="updating" size={16} />
        ) : installed || result?.state === 'current' ? (
          <CircleCheck size={17} />
        ) : null}
        {activity ? progress[activity] : result && updateMessage(result)}
      </p>
      {actionRequired && (
        <p className="muted">
          Your library stays in this browser. Backups are unencrypted and exclude unfinished drafts.
        </p>
      )}
      {actionRequired && block && (
        <p className="update-warning" role="status">
          {block}
        </p>
      )}
      {notice && <p role="alert">{notice}</p>}
      <div className="row wrap">
        {offer ? (
          <button
            className="btn primary"
            disabled={!!activity || !!block}
            onClick={() => {
              if (safe()) void run(offer)
            }}
          >
            <ArrowDownToLine size={16} />
            {offer.release === appVersion ? 'Repair local files' : 'Install update'}
          </button>
        ) : installed ? (
          <button className="btn primary" disabled={!!activity || !!block} onClick={reload}>
            <RotateCw size={16} />
            Reload Lumen
          </button>
        ) : (
          result &&
          !['disabled', 'busy'].includes(result.state) && (
            <button
              className="btn"
              disabled={!!activity}
              onClick={() => void run(retry ? 'status' : 'check')}
            >
              <RefreshCw size={16} />
              {retry ? 'Retry connection' : 'Check for updates'}
            </button>
          )
        )}
        {actionRequired && (
          <button
            className="btn"
            disabled={!!activity || busy || revision.status !== 'saved'}
            onClick={() => {
              requestBackup(true)
              backup()
            }}
          >
            <Download size={16} />
            Back up first
          </button>
        )}
      </div>
      {requestedBackup && actionRequired && status && <p role="status">{status}</p>}
      {result && !retry && !['disabled', 'ready'].includes(result.state) && (
        <small className="muted">
          Updates come from yoreign/lumen on GitHub. Lumen checks only when you ask.
        </small>
      )}
    </section>
  )
}
