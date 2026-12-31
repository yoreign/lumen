// Only cache the static application. All paths are emitted by Vite, never
// supplied by a message or derived from a learner's library.
const assets = __STATIC_PATHS__
const expected = __ASSET_DIGESTS__

async function matchesBuild(path, response) {
  if (!response || response.status !== 200) return false
  const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (path.endsWith('.html') && type !== 'text/html') return false
  if (path.endsWith('.css') && type !== 'text/css') return false
  if (
    (path.endsWith('.js') || path.endsWith('.mjs')) &&
    !['text/javascript', 'application/javascript'].includes(type)
  )
    return false
  const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer())
  return btoa(String.fromCharCode(...new Uint8Array(digest))) === expected[path]
}
const cacheName = 'lumen-static-' + __VERSION__
const paths = new Set(assets)

// Browsers also look for worker updates without going through Settings.
// A launcher that fell back to an older build must not silently displace a
// newer offline library reader when the last window closes.
async function guardVersion() {
  if (!self.registration.active) return
  const incoming = __RELEASE__.split('.').map(Number)
  const index = new URL('index.html', self.registration.scope).href
  for (const key of await caches.keys()) {
    if (!key.startsWith('lumen-static-') || key === cacheName) continue
    const page = await caches.match(index, { cacheName: key })
    if (!page) continue
    const version = (await page.text()).match(
      /<meta name="lumen-version" content="(\d{1,8}\.\d{1,8}\.\d{1,8})"/,
    )?.[1]
    if (!version) continue // Older builds did not include a release number.
    const previous = version.split('.').map(Number)
    const part = previous.findIndex((n, i) => n !== incoming[i])
    if (part >= 0 && previous[part] > incoming[part]) throw Error('Keep the newer offline copy')
  }
}

async function populate(cache, files) {
  // Retain only a few simultaneous fetches even with the full PDF.js CMap set.
  for (let i = 0; i < files.length; i += 10) {
    await Promise.all(
      files.slice(i, i + 10).map(async (path) => {
        const response = await fetch(path, { cache: 'reload', redirect: 'error' })
        if (!(await matchesBuild(path, response.clone())))
          throw Error('Offline file does not match this version')
        await cache.put(path, response)
      }),
    )
  }
}

async function missingFiles(cache, deep = false) {
  if (deep) {
    const missing = []
    for (let i = 0; i < assets.length; i += 10) {
      await Promise.all(
        assets.slice(i, i + 10).map(async (path) => {
          if (!(await matchesBuild(path, await cache.match(path)))) missing.push(path)
        }),
      )
    }
    return missing
  }
  const present = new Set((await cache.keys()).map((request) => request.url))
  return assets.filter((path) => !present.has(new URL(path, self.location.origin).href))
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await guardVersion()
      const cache = await caches.open(cacheName)
      try {
        await populate(cache, assets)
        if ((await missingFiles(cache)).length) throw Error('Incomplete offline copy')
      } catch (error) {
        // A failed upgrade must leave the active version usable.
        await caches.delete(cacheName)
        throw error
      }
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => key.startsWith('lumen-static-') && key !== cacheName)
          .map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('message', (event) => {
  const port = event.ports[0]
  if (!port || event.origin !== self.location.origin) return
  if (event.data?.task === 'lumen:activate') {
    // Installation normally waits for all tabs to close. The learner can
    // explicitly reload one tab into a specific, fully verified offline build.
    event.waitUntil(
      (async () => {
        try {
          if (cacheName !== 'lumen-static-' + event.data.build || event.source?.type !== 'window')
            throw Error('Unexpected worker')
          const cache = await caches.open(cacheName)
          if ((await missingFiles(cache, true)).length) throw Error('Incomplete offline copy')
          const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
          if (tabs.length !== 1 || tabs[0].id !== event.source.id) {
            port.postMessage('other-tabs')
            return
          }
          await self.skipWaiting()
          port.postMessage('ready')
        } catch {
          port.postMessage('failed')
        }
      })(),
    )
    return
  }
  if (!['lumen:count', 'lumen:check', 'lumen:repair'].includes(event.data)) return
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(cacheName)
        let missing = await missingFiles(cache, event.data !== 'lumen:count')
        if (missing.length && event.data === 'lumen:repair') {
          await populate(cache, missing)
          missing = await missingFiles(cache)
        }
        port.postMessage({ missing: missing.length, total: assets.length })
      } catch {
        port.postMessage({ error: true })
      }
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  if (!paths.has(path)) return
  // CacheStorage can be evicted or permission to use it withdrawn. A failed
  // cache lookup should not turn an online request into a network error.
  event.respondWith(
    (async () => {
      const entry = await caches.match(path, { cacheName }).catch(() => undefined)
      return entry ?? fetch(event.request)
    })(),
  )
})
