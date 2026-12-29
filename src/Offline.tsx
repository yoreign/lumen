import { useEffect, useState } from 'react'
import { CloudOff, Check } from 'lucide-react'

export function Offline() {
  const [status, setStatus] = useState<'inactive' | 'installing' | 'ready' | 'failed'>('inactive')
  const [waiting, setWaiting] = useState(false)
  const [persistent, setPersistent] = useState(false)
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    navigator.serviceWorker
      .getRegistration('/')
      .then((reg) => {
        if (reg?.waiting) setWaiting(true)
        if (reg?.active?.scriptURL.endsWith('/sw.js')) setStatus('ready')
      })
      .catch(() => {})
    navigator.storage
      ?.persisted?.()
      .then(setPersistent)
      .catch(() => {})
  }, [])
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return null
  async function enable() {
    setStatus('installing')
    void navigator.storage
      ?.persist?.()
      .then(setPersistent)
      .catch(() => {})
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      const worker = reg.installing || reg.active
      if (!worker) throw Error()
      const update = () => {
        if (worker.state === 'activated') setStatus('ready')
        if (worker.state === 'redundant') setStatus('failed')
      }
      worker.addEventListener('statechange', update)
      update()
    } catch {
      setStatus('failed')
    }
  }
  return (
    <div className="stack">
      <h3 className="row">
        <CloudOff size={17} />
        Offline access
      </h3>
      {status === 'ready' ? (
        <p role="status" className="row">
          <Check size={16} />
          Ready offline in this browser.
        </p>
      ) : (
        <>
          <p className="muted">
            Keep a copy of the app and reader on this device so you can study without a network
            connection.
          </p>
          <button className="btn" disabled={status === 'installing'} onClick={enable}>
            {status === 'installing' ? 'Preparing offline files…' : 'Enable offline access'}
          </button>
          {status === 'failed' && (
            <p role="alert">
              Couldn’t cache all files. Check available storage and your connection, then retry.
            </p>
          )}
        </>
      )}
      {waiting && <p>Close every Lumen tab and reopen the app to finish updating your offline copy.</p>}
      {persistent && (
        <small className="muted">Persistent storage is enabled. Keep external backups too.</small>
      )}
    </div>
  )
}
