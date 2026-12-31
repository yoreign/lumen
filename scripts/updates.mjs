// The browser can request a check and approve a specific release. It cannot
// supply downloads, choose a repository, forward credentials or write a path.
import { assetName, digest, maxDownload, newer, unpack, validVersion } from './update-bundle.mjs'
import { installed, persist } from './update-store.mjs'

const repository = 'yoreign/lumen'
const latest = 'https://api.github.com/repos/' + repository + '/releases/latest'
const download = 'https://github.com/' + repository + '/releases/download/'
const hosts = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com'])
const validHash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

class UpdateError extends Error {}
function fail(state) {
  throw new UpdateError(state)
}

async function read(fetcher, url, limit, metadata = false) {
  // The digest and the download both rely on an authenticated GitHub
  // connection. Refuse a global opt-out even when inherited from a shell.
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') fail('unreachable')
  const signal = AbortSignal.timeout(metadata ? 15000 : 120000)
  const request = (target) =>
    fetcher(target, {
      signal,
      redirect: 'manual',
      cache: 'no-store',
      credentials: 'omit',
      headers: {
        'User-Agent': 'Lumen-Updater/1',
        Accept: metadata ? 'application/vnd.github+json' : 'application/octet-stream',
        'Accept-Encoding': 'identity',
      },
    })
  let response = await request(url)
  try {
    // Metadata must come directly from the pinned API. Only the download
    // may redirect, once, to GitHub's HTTPS release storage.
    if (!metadata && [301, 302, 303, 307, 308].includes(response.status)) {
      const to = new URL(response.headers.get('location') || '', url)
      if (to.protocol !== 'https:' || to.port || to.username || to.password || !hosts.has(to.hostname))
        fail('unverified')
      await response.body?.cancel()
      response = await request(to.href)
    }
    if (metadata && response.status === 404) return null
    if ([403, 429].includes(response.status)) fail('limited')
    if (response.status !== 200 || !response.body) fail('unreachable')
    if (
      (response.headers.get('content-encoding') || 'identity') !== 'identity' ||
      Number(response.headers.get('content-length')) > limit
    )
      fail('unverified')
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      size += chunk.byteLength
      if (size > limit) fail('unverified')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks, size)
  } finally {
    if (!response.bodyUsed) await response.body?.cancel().catch(() => {})
  }
}

async function check(fetcher, current) {
  const bytes = await read(fetcher, latest, 1024 * 1024, true)
  if (!bytes) return { state: 'unpublished' }
  let metadata
  try {
    metadata = JSON.parse(bytes.toString())
  } catch {
    fail('unverified')
  }
  const tag = metadata?.tag_name
  const release = typeof tag === 'string' && tag.replace(/^v/, '')
  if (metadata?.draft !== false || metadata.prerelease !== false || !validVersion(release))
    fail('unverified')
  if (!newer(release, current)) return { state: 'current' }
  if (!Array.isArray(metadata.assets)) fail('unverified')
  const matches = metadata.assets.filter((item) => item?.name === assetName)
  if (!matches.length) return { state: 'incompatible', release }
  const asset = matches[0]
  const size = asset.size
  const url = download + tag + '/' + assetName
  if (
    matches.length !== 1 ||
    asset.state !== 'uploaded' ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > maxDownload ||
    asset.browser_download_url !== url ||
    typeof asset.digest !== 'string' ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest)
  )
    fail('unverified')
  return { state: 'available', release, hash: asset.digest.slice(7), size, url }
}

function action(req) {
  const { method, url, headers, socket } = req
  const local = new URL('http://127.0.0.1:' + socket.localPort)
  if (
    socket.localAddress !== '127.0.0.1' ||
    socket.remoteAddress !== '127.0.0.1' ||
    headers.host !== local.host ||
    headers['x-lumen-update'] !== '1' ||
    (headers['sec-fetch-site'] && headers['sec-fetch-site'] !== 'same-origin') ||
    (headers.origin && headers.origin !== local.origin) ||
    headers['transfer-encoding'] !== undefined ||
    (headers['content-length'] ?? '0') !== '0'
  )
    return
  if (method === 'GET' && url === '/api/updates') return 'status'
  if (method !== 'POST' || headers.origin !== local.origin) return
  if (url === '/api/updates/check') return 'check'
  if (
    url === '/api/updates/install' &&
    validVersion(headers['x-lumen-version']) &&
    validHash(headers['x-lumen-digest'])
  )
    return 'install'
}

// prepare() builds an in-memory snapshot. Its commit callback only swaps a
// reference, after the package has been verified on disk and atomically moved.
export function createUpdater(root, base, prepare, fetcher = fetch) {
  let current = installed(root, base)
  if (current.files) prepare(current.files)()
  let busy = false
  return async function handle(req, res) {
    const task = action(req)
    if (!task) return res.writeHead(403, { 'Cache-Control': 'no-store' }).end()
    const send = (state, extra = {}) => {
      const { version, build, recovered } = current
      res.writeHead(200, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ state, version, build, recovered, ...extra }))
    }
    if (busy) return send('busy')
    if (task === 'status') return send('ready')
    busy = true
    try {
      const info = await check(fetcher, current.version)
      const { state, url, ...details } = info
      if (task === 'check') return send(state, details)
      // Recheck GitHub at the point of consent. A replaced asset or newer
      // release always requires a fresh choice from the user.
      if (
        state !== 'available' ||
        req.headers['x-lumen-version'] !== info.release ||
        req.headers['x-lumen-digest'] !== info.hash
      )
        return send('changed')
      const data = await read(fetcher, url, info.size)
      if (data.length !== info.size || digest(data) !== info.hash) fail('unverified')
      let next, activate
      try {
        next = unpack(data)
        if (next.version !== info.release) fail('unverified')
        activate = prepare(next.files)
      } catch {
        fail('unverified')
      }
      if (res.destroyed) return
      const disk = installed(root, base)
      if (disk.version !== current.version || disk.build !== current.build) return send('changed')
      let slot
      try {
        slot = persist(root, disk, data, info.hash)
      } catch {
        fail('storage')
      }
      activate()
      current = { version: next.version, build: next.build, slot, recovered: false }
      send('installed')
    } catch (error) {
      send(error instanceof UpdateError ? error.message : 'unreachable')
    } finally {
      busy = false
    }
  }
}
