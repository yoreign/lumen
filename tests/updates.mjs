// Exercise the real loopback handler with a controlled upstream, never a
// browser-selectable feed. Isolation matters even for failed installations.
import { execFileSync } from 'node:child_process'
import { dirname } from 'node:path'
import { installed, persist } from '../scripts/update-store.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { assetName, digest } from '../scripts/update-bundle.mjs'
import { createUpdater } from '../scripts/updates.mjs'
import { build, bundle } from './update-fixtures.mjs'

const latest = 'https://api.github.com/repos/yoreign/lumen/releases/latest'
const download = 'https://github.com/yoreign/lumen/releases/download/'
const storage = 'https://release-assets.githubusercontent.com/github-production-release-asset/test'
const base = { version: '2.3.0', build: 'b'.repeat(18) }

function release(version = '2.4.0', data = bundle(version)) {
  const tag_name = 'v' + version
  return {
    draft: false,
    prerelease: false,
    tag_name,
    assets: [
      {
        name: assetName,
        state: 'uploaded',
        browser_download_url: download + tag_name + '/' + assetName,
        digest: 'sha256:' + digest(data),
        size: data.length,
      },
    ],
  }
}

async function launch(t) {
  mkdirSync('.cache', { recursive: true })
  const root = mkdtempSync('.cache/update-')
  const calls = []
  const upstream = {
    metadata: () => Response.json(release()),
    redirect: () => Response.redirect(storage, 302),
    data: () => new Response(bundle()),
  }
  const transport = async (url, options) => {
    calls.push([url, options])
    if (url === latest) return upstream.metadata()
    if (url === storage) return upstream.data()
    if (url.startsWith(download)) return upstream.redirect()
    throw Error('Unexpected request')
  }
  let active, handler
  function restart() {
    active = undefined
    handler = createUpdater(
      root,
      base,
      (files) => () => {
        active = files
      },
      transport,
    )
  }
  restart()
  const server = createServer((req, res) => handler(req, res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await once(server, 'close')
    rmSync(root, { force: true, recursive: true })
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const headers = { Origin: origin, 'X-Lumen-Update': '1', 'Sec-Fetch-Site': 'same-origin' }
  const request = (path = '', opts = {}) =>
    fetch(origin + '/api/updates' + path, { method: path ? 'POST' : 'GET', headers, ...opts })
  const call = async (path = '', opts = {}) => {
    const response = await request(path, opts)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return response.json()
  }
  const check = () => call('/check')
  const install = (info) =>
    call('/install', {
      headers: { ...headers, 'X-Lumen-Version': info.release, 'X-Lumen-Digest': info.hash },
    })
  return { root, calls, upstream, headers, request, call, check, install, restart, active: () => active }
}

test('the local status is private and never performs a network check', async (t) => {
  const { request, call, headers, calls, root } = await launch(t)
  assert.deepEqual(await call(), { state: 'ready', ...base, recovered: false })
  for (const opts of [
    { headers: {} },
    { headers: { 'X-Lumen-Update': '1' } },
    { headers: { ...headers, Origin: 'null' } },
    { headers: { ...headers, Origin: 'http://localhost:4173' } },
    { headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' } },
    { method: 'GET' },
    { method: 'OPTIONS' },
    { body: 'unexpected' },
  ]) {
    const res = await request('/check', opts)
    assert.equal(res.status, 403)
    assert.equal(res.headers.get('access-control-allow-origin'), null)
  }
  for (const path of ['/install', '/check?other=1', '/', '/unknown'])
    assert.equal((await request(path)).status, 403)
  assert.deepEqual(calls, [])
  assert.deepEqual(readdirSync(root), [])
})

test('an insecure parent environment cannot turn off update verification', async (t) => {
  const { check, calls } = await launch(t)
  const original = process.env.NODE_TLS_REJECT_UNAUTHORIZED
  try {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
    assert.equal((await check()).state, 'unreachable')
    assert.deepEqual(calls, [])
  } finally {
    if (original === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED
    else process.env.NODE_TLS_REJECT_UNAUTHORIZED = original
  }
})

test('no release, rate limits, incompatible or unverified metadata and older versions are distinct', async (t) => {
  const { upstream, check, calls } = await launch(t)
  for (const [status, state] of [
    [404, 'unpublished'],
    [403, 'limited'],
    [429, 'limited'],
    [500, 'unreachable'],
    [302, 'unreachable'],
  ]) {
    upstream.metadata = () => new Response('', { status })
    assert.equal((await check()).state, state)
  }
  upstream.metadata = () => {
    throw Error('private diagnostics')
  }
  assert.equal((await check()).state, 'unreachable')
  upstream.metadata = () => new Response('x'.repeat(1024 * 1024 + 1))
  assert.equal((await check()).state, 'unverified')
  const normal = release()
  const a = normal.assets[0]
  for (const bad of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'v9.9.9-beta' },
    { assets: [a, a] },
    ...[
      { size: 0 },
      { size: 33 * 1024 * 1024 },
      { size: 1.1 },
      { state: 'new' },
      { digest: null },
      { digest: 'sha256:broken' },
      { browser_download_url: 'https://example.org/package.gz' },
    ].map((change) => ({ assets: [{ ...a, ...change }] })),
  ]) {
    upstream.metadata = () => Response.json({ ...normal, ...bad })
    assert.equal((await check()).state, 'unverified')
  }
  upstream.metadata = () => Response.json({ ...normal, assets: [] })
  assert.equal((await check()).state, 'incompatible')
  for (const version of [base.version, '2.2.9']) {
    upstream.metadata = () => Response.json(release(version))
    assert.equal((await check()).state, 'current')
  }
  for (const [url, opts] of calls) {
    assert.equal(url, latest)
    assert.equal(opts.redirect, 'manual')
    assert.equal(opts.credentials, 'omit')
    assert.deepEqual(Object.keys(opts.headers).sort(), ['Accept', 'Accept-Encoding', 'User-Agent'])
    assert.equal(opts.body, undefined)
  }
})

test('replacing a release, untrusted redirects, short reads and corruption leave the current build alone', async (t) => {
  const { upstream, check, install, calls, root, active, call } = await launch(t)
  const approved = await check()
  assert.equal(approved.state, 'available')
  assert.equal(approved.url, undefined)
  const normal = { ...upstream }
  upstream.metadata = () => Response.json(release('2.4.0', bundle('2.4.0', 'c'.repeat(18))))
  assert.equal((await install(approved)).state, 'changed')
  upstream.metadata = () => Response.json(release('2.5.0'))
  assert.equal((await install(approved)).state, 'changed')
  assert.ok(calls.every(([url]) => url === latest))
  upstream.metadata = normal.metadata
  for (const url of [
    'http://release-assets.githubusercontent.com/file',
    'https://example.org/file',
    'https://release-assets.githubusercontent.com.example.org/',
    'https://release-assets.githubusercontent.com:8181/',
  ]) {
    upstream.redirect = () => Response.redirect(url, 302)
    assert.equal((await install(approved)).state, 'unverified')
    assert.ok(!calls.some(([target]) => target === url))
  }
  upstream.redirect = normal.redirect
  for (const bytes of [
    Buffer.from('short'),
    Buffer.alloc(approved.size),
    Buffer.alloc(approved.size + 1),
  ]) {
    upstream.data = () => new Response(bytes)
    assert.equal((await install(approved)).state, 'unverified')
  }
  for (const data of [
    bundle('2.3.0'),
    bundle('2.4.0', undefined, (files) => files.delete('/ocr/eng.bin')),
  ]) {
    upstream.metadata = () => Response.json(release('2.4.0', data))
    upstream.data = () => new Response(data)
    assert.equal((await install(await check())).state, 'unverified')
  }
  assert.equal(active(), undefined)
  assert.equal((await call()).version, base.version)
  assert.deepEqual(readdirSync(root), [])
})

test('only one writer can install, and a verified version survives restart with automatic fallback', async (t) => {
  const { root, check, install, upstream, active, call, restart } = await launch(t)
  let respond, started
  const waiting = new Promise((r) => {
    started = r
  })
  upstream.data = () =>
    new Promise((r) => {
      respond = r
      started()
    })
  const approved = await check()
  const result = install(approved)
  await waiting
  assert.equal((await install(approved)).state, 'busy')
  assert.equal((await check()).state, 'busy')
  assert.equal(active(), undefined)
  respond(new Response(bundle()))
  assert.equal((await result).state, 'installed')
  assert.match(active().get('/index.html').toString(), /2.4.0/)
  restart()
  assert.equal((await call()).version, '2.4.0')
  assert.equal((await check()).state, 'current')
  const data = bundle('2.5.0', 'c'.repeat(18))
  upstream.metadata = () => Response.json(release('2.5.0', data))
  upstream.data = () => new Response(data)
  const second = await check()
  const a = join(root, '.lumen-update-v1-a')
  const b = join(root, '.lumen-update-v1-b')
  const before = readFileSync(a)
  // A protected or invalid destination must not change the live app.
  symlinkSync('.lumen-update-v1-a', b)
  assert.equal((await install(second)).state, 'storage')
  assert.equal((await call()).version, '2.4.0')
  assert.deepEqual(readFileSync(a), before)
  rmSync(b)
  assert.equal((await install(second)).state, 'installed')
  restart()
  assert.equal((await call()).version, '2.5.0')
  assert.deepEqual(readFileSync(a), before)
  writeFileSync(b, 'truncated')
  restart()
  assert.equal((await call()).version, '2.4.0')
  assert.equal((await call()).recovered, true)
  writeFileSync(a, 'also damaged')
  restart()
  assert.equal((await call()).version, base.version)
  assert.equal(active(), undefined)
})

test('Python picks up a Node-installed update and leaves a verified newer one for Node', (t) => {
  mkdirSync('.cache', { recursive: true })
  const root = mkdtempSync('.cache/portable-cross-')
  t.after(() => rmSync(root, { force: true, recursive: true }))
  for (const [name, value] of build(base.version, base.build)) {
    const path = join(root, 'dist', name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, value)
  }
  writeFileSync(join(root, 'dist', 'private.lumen'), 'not an asset')
  const initial = bundle()
  persist(root, base, initial, digest(initial))
  writeFileSync(join(root, 'next.gz'), bundle('2.5.0', 'c'.repeat(18)))
  execFileSync('python3', ['-IS', 'tests/update-python.py', root], { timeout: 15000, stdio: 'inherit' })
  assert.equal(installed(root, base).version, '2.5.0')
  writeFileSync(join(root, '.lumen-update-v1-b'), 'truncated')
  assert.equal(installed(root, base).version, '2.4.0')
})
