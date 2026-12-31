import { Component, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { CircleAlert, Download, House, RotateCw } from 'lucide-react'
import { draftCount, watchDraftCount } from './drafts'
import { trial } from './edition'
import Modal from './Modal'
import { downloadLibrary } from './storage/downloadLibrary'
import type { Store } from './store'

type Props = {
  children: ReactNode
  store: Store
  home?: () => void
  dismiss?: () => void
}

function Problem({ store, home, dismiss, retry }: { retry: () => void } & Omit<Props, 'children'>) {
  const { data, status, disconnected } = useSyncExternalStore(store.subscribe, store.snapshot)
  const drafts = useSyncExternalStore(watchDraftCount, draftCount)
  const [busy, setBusy] = useState(false)
  const [recover, setRecover] = useState(false)
  const [message, setMessage] = useState('')
  const pending = status === 'saving' || status === 'restoring'
  const canReload = !trial && !disconnected && status === 'saved' && !drafts
  async function save() {
    setBusy(true)
    setMessage('Gathering your books…')
    try {
      const result = await downloadLibrary(store, data, setMessage, recover)
      setRecover(result === 'retry')
    } catch {
      setMessage('The download failed. Keep this tab open and try again.')
    } finally {
      setBusy(false)
    }
  }
  const content = (
    <div className="empty-state load-problem">
      <CircleAlert size={26} />
      <h2 tabIndex={-1} data-initial-focus>
        {dismiss ? 'This dialog could not open' : 'This view could not load'}
      </h2>
      <p role="alert">
        {trial
          ? 'Keep the trial open. Reloading clears your work.'
          : canReload
            ? 'Check that the local launcher is running, then reload to try again. Keep your browser’s site data.'
            : 'Keep this tab open. Resolve any save warnings and finish drafts before reloading.'}
      </p>
      <p>Backups are unencrypted and exclude unfinished drafts.</p>
      <div className="row wrap">
        {dismiss ? (
          <button className="btn primary" onClick={dismiss}>
            Return to workspace
          </button>
        ) : home ? (
          <button className="btn primary" onClick={home}>
            <House size={16} />
            Back to Desk
          </button>
        ) : (
          <button className="btn primary" disabled={busy} onClick={retry}>
            Try again
          </button>
        )}
        <button className="btn" disabled={busy || pending} onClick={save}>
          <Download size={16} />
          {recover ? 'Download recovery copy' : 'Export backup'}
        </button>
        {canReload && (
          <button
            className="btn"
            disabled={busy}
            onClick={() => {
              if (store.snapshot().status === 'saved' && !draftCount()) location.reload()
            }}
          >
            <RotateCw size={16} />
            Reload
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  )
  return dismiss ? (
    <Modal kind="unavailable" label="Dialog unavailable" dismiss={dismiss}>
      {content}
    </Modal>
  ) : (
    content
  )
}

// Dialogs and workspaces are independent boundaries. Failure to import an
// optional panel must not unmount a reader or interrupt an active review.
export class LoadBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    const { store, home, dismiss } = this.props
    return (
      <Problem
        store={store}
        home={home}
        dismiss={dismiss}
        retry={() => this.setState({ failed: false })}
      />
    )
  }
}

export function OpeningDialog({ dismiss }: { dismiss: () => void }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 400)
    return () => clearTimeout(timer)
  }, [])
  if (!visible) return null
  return (
    <Modal kind="opening" label="Opening dialog" dismiss={dismiss}>
      <h2 role="status">Opening…</h2>
      <div className="modal-actions">
        <button className="btn" onClick={dismiss}>
          Cancel
        </button>
      </div>
    </Modal>
  )
}
