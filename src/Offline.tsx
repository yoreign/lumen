import { useCallback, useEffect, useRef, useState } from 'react'
import { CloudOff, Check, RefreshCw } from 'lucide-react'

type Status = 'checking' | 'inactive' | 'installing' | 'ready' | 'repair' | 'failed' | 'removing'
type Bundle = { total: number; missing: number }
const ownWorker = (w: ServiceWorker | null | undefined) =>
  w?.scriptURL === new URL('/sw.js', location.origin).href

type Check = 'count' | 'check' | 'repair'
function ask(worker: ServiceWorker, task: Check) {
  return new Promise<Bundle>((resolve, reject) => {
    const channel = new MessageChannel()
    const timeout = setTimeout(
      () => {
        channel.port1.close()
        reject(Error('No worker response'))
      },
      task === 'count' ? 12000 : 90000,
    )
    channel.port1.onmessage = (e) => {
      clearTimeout(timeout)
      channel.port1.close()
      const counts = e.data
      if (
        !Number.isSafeInteger(counts?.missing) ||
        !Number.isSafeInteger(counts?.total) ||
        !counts.total
      )
        reject(Error('Could not verify the offline copy'))
      else resolve(counts)
    }
    worker.postMessage('lumen:' + task, [channel.port2])
  })
}

export function Offline() {
  const [status, setStatus] = useState<Status>('checking')
  const [counts, setCounts] = useState<Bundle>()
  const [reg, setReg] = useState<ServiceWorkerRegistration>()
  const [waiting, setWaiting] = useState(false)
  const [persistent, setPersistent] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [notice, setNotice] = useState('')
  const generation = useRef(0)
  const removing = useRef(false)
  const available = import.meta.env.PROD && 'serviceWorker' in navigator && 'caches' in window

  const inspect = useCallback(
    async (registration?: ServiceWorkerRegistration, task: Check = 'count') => {
      const sequence = ++generation.current
      setWaiting(!!registration?.waiting)
      const worker = registration?.active
      if (!worker || !ownWorker(worker) || worker.state !== 'activated') {
        setStatus(
          registration?.installing || registration?.waiting || worker?.state === 'activating'
            ? 'installing'
            : 'inactive',
        )
        return
      }
      setStatus(task === 'repair' ? 'installing' : 'checking')
      try {
        const result = await ask(worker, task)
        if (sequence !== generation.current) return
        setCounts(result)
        setStatus(result.missing ? 'repair' : 'ready')
        if (!result.missing && task !== 'count')
          setNotice(
            task === 'repair'
              ? 'Offline files repaired.'
              : 'Verified ' + result.total + ' files against this build.',
          )
      } catch {
        if (sequence === generation.current) setStatus('failed')
      }
    },
    [],
  )

  useEffect(() => {
    if (!available) return
    let stale = false
    navigator.serviceWorker
      .getRegistration('/')
      .then((r) => {
        if (stale) return
        if (r && ownWorker(r.active || r.waiting || r.installing)) setReg(r)
        else setStatus('inactive')
      })
      .catch(() => {
        if (!stale) setStatus('failed')
      })
    navigator.storage
      ?.persisted?.()
      .then((v) => {
        if (!stale) setPersistent(v)
      })
      .catch(() => {})
    return () => {
      stale = true
      generation.current++
    }
  }, [available])

  useEffect(() => {
    if (!reg) return
    const tracked = new Set<ServiceWorker>()
    function watch() {
      if (!reg || removing.current) return
      for (const w of [reg.installing, reg.waiting, reg.active]) {
        if (w && !tracked.has(w)) {
          tracked.add(w)
          w.addEventListener('statechange', watch)
        }
      }
      if (
        [...tracked].some((w) => w.state === 'redundant') &&
        !reg.active &&
        !reg.waiting &&
        !reg.installing
      ) {
        setStatus('failed')
        return
      }
      void inspect(reg)
    }
    reg.addEventListener('updatefound', watch)
    navigator.serviceWorker.addEventListener('controllerchange', watch)
    watch()
    return () => {
      reg.removeEventListener('updatefound', watch)
      navigator.serviceWorker.removeEventListener('controllerchange', watch)
      for (const worker of tracked) worker.removeEventListener('statechange', watch)
      generation.current++
    }
  }, [reg, inspect])

  if (!available) return null
  async function enable() {
    setStatus('installing')
    setNotice('')
    void navigator.storage
      ?.persist?.()
      .then(setPersistent)
      .catch(() => {})
    try {
      const r = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      if (!r.active && !r.waiting && !r.installing) throw Error()
      if (r === reg) await inspect(r)
      else setReg(r)
    } catch {
      setStatus('failed')
    }
  }
  async function disable() {
    generation.current++
    removing.current = true
    setStatus('removing')
    setConfirm(false)
    setNotice('')
    try {
      if (reg) await reg.unregister()
      const keys = await caches.keys()
      await Promise.all(keys.filter((k) => k.startsWith('lumen-static-')).map((k) => caches.delete(k)))
      setReg(undefined)
      setWaiting(false)
      setCounts(undefined)
      setStatus('inactive')
      setNotice('Offline copy removed. Your library is still in this browser.')
    } catch {
      setStatus('failed')
      setNotice('Could not remove all offline files. Reconnect and retry.')
    } finally {
      removing.current = false
    }
  }
  const checking = status === 'checking'
  const busy = checking || status === 'installing' || status === 'removing'
  return (
    <section className="stack" aria-label="Offline access">
      <h3 className="row">
        <CloudOff size={17} />
        Offline access
      </h3>
      {status === 'ready' && (
        <p role="status" className="row">
          <Check size={16} />
          Ready offline in this browser.
        </p>
      )}
      {status === 'inactive' && (
        <p className="muted">Save Lumen and its reader tools here for use without a connection.</p>
      )}
      {busy && (
        <p className="muted" role="status">
          {checking
            ? 'Checking offline files…'
            : status === 'removing'
              ? 'Removing offline files…'
              : 'Preparing offline files…'}
        </p>
      )}
      {status === 'failed' && (
        <p role="alert">
          Couldn’t verify all offline files. Check your connection and available storage, then try again.
        </p>
      )}
      {status === 'repair' && counts && (
        <p role="alert">
          {counts.missing} of {counts.total} offline files missing or damaged. Connect to repair this
          copy.
        </p>
      )}
      {waiting && <p>Close every Lumen tab and reopen the app to finish updating your offline copy.</p>}
      {notice && <p role="status">{notice}</p>}
      {!confirm && !busy && (
        <div className="row wrap">
          {!reg?.active ? (
            <button className="btn" onClick={enable}>
              Enable offline access
            </button>
          ) : status === 'ready' ? (
            <button
              className="btn"
              onClick={() => {
                setNotice('')
                void inspect(reg, 'check')
              }}
            >
              <RefreshCw size={15} />
              Check offline files
            </button>
          ) : (
            <button
              className="btn"
              onClick={() => {
                setNotice('')
                void inspect(reg, 'repair')
              }}
            >
              Repair offline files
            </button>
          )}
          {!!reg && (
            <button className="inline-action" onClick={() => setConfirm(true)}>
              Disable offline access
            </button>
          )}
        </div>
      )}
      {confirm && (
        <div className="stack">
          <p>
            Remove the offline app files? Your books, notes and study history stay on this device. You’ll
            need a connection to open Lumen again.
          </p>
          <div className="row wrap">
            <button className="btn" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button className="btn danger" onClick={disable}>
              Remove offline files
            </button>
          </div>
        </div>
      )}
      {persistent && (
        <small className="muted">Persistent storage is enabled. Keep external backups too.</small>
      )}
    </section>
  )
}
