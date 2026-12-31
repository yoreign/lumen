// Only refresh an existing offline installation. Installing Lumen on disk
// should never opt the user into persistent browser caches.
function waitFor(worker: ServiceWorker, states: ServiceWorkerState[]) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(done, 90_000)
    function done() {
      clearTimeout(timer)
      worker.removeEventListener('statechange', changed)
      if (states.includes(worker.state)) resolve()
      else reject(Error('Offline update stopped'))
    }
    function changed() {
      if (states.includes(worker.state) || worker.state === 'redundant') done()
    }
    worker.addEventListener('statechange', changed)
    changed()
  })
}

function activate(worker: ServiceWorker, build: string) {
  return new Promise<'ready' | 'other-tabs'>((resolve, reject) => {
    const channel = new MessageChannel()
    const timer = setTimeout(done, 90000)
    function done(result?: unknown) {
      channel.port1.close()
      clearTimeout(timer)
      if (result === 'ready' || result === 'other-tabs') resolve(result)
      else reject(Error('Offline build could not be verified'))
    }
    channel.port1.onmessage = (e) => done(e.data)
    try {
      worker.postMessage({ task: 'lumen:activate', build }, [channel.port2])
    } catch {
      done()
    }
  })
}

export async function refreshOffline(build: string, safe: () => boolean) {
  if (!('serviceWorker' in navigator)) return 'ready'
  const registration = await navigator.serviceWorker.getRegistration('/')
  if (!registration) return 'ready'
  const url = new URL('/sw.js', location.origin).href
  const active = registration.active ?? registration.waiting ?? registration.installing
  if (active?.scriptURL !== url) throw Error('Unknown offline worker')
  await registration.update()
  const worker = registration.installing ?? registration.waiting ?? registration.active
  if (worker?.scriptURL !== url) throw Error('Offline update unavailable')
  await waitFor(worker, ['installed', 'activating', 'activated'])
  if (!safe()) return 'interrupted'
  const result = await activate(worker, build)
  if (result !== 'ready') return result
  await waitFor(worker, ['activated'])
  return 'ready'
}
