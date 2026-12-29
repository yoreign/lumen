// Only cache the static public application. A user's library lives in IndexedDB.
const assets = __STATIC_PATHS__
const cacheName = 'lumen-static-' + __VERSION__
const paths = new Set(assets)
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName)
      try {
        // Keep network and file descriptor use bounded, including PDF.js CMaps.
        for (let i = 0; i < assets.length; i += 10) {
          const batch = assets.slice(i, i + 10)
          await Promise.all(
            batch.map(async (path) => {
              const response = await fetch(path, { cache: 'reload', redirect: 'error' })
              if (
                !response.ok ||
                (response.headers.get('content-type')?.startsWith('text/html') && path !== '/index.html')
              )
                throw Error('Offline file unavailable')
              await cache.put(path, response)
            }),
          )
        }
      } catch (error) {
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
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  if (!paths.has(path)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName)
      return (await cache.match(path)) ?? fetch(event.request)
    })(),
  )
})
