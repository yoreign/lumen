import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { expect, test } from './harness'

// Exercise the production worker on a tiny isolated origin. A page outside the
// worker's scope can observe activation even after the last controlled tab closes.
const scope = '/study/'
const index = scope + 'index.html'
const script = scope + 'app.js'
const stylesheet = scope + 'paper.css'
const files = [index, script, stylesheet]

function release(template: string, name: string, damaged = false, version = '2.10.0') {
  const content: Record<string, string> = {
    [index]:
      '<!doctype html><meta name="lumen-version" content="' +
      version +
      '"><link rel="stylesheet" href="paper.css"><script src="app.js"></script>',
    [script]: 'document.title = "Reader ' + name + '"',
    [stylesheet]: 'body { color: #224; }',
  }
  const digests = Object.fromEntries(
    files.map((path) => [path, createHash('sha256').update(content[path]).digest('base64')]),
  )
  content['/sw.js'] = template
    .replace('__STATIC_PATHS__', JSON.stringify(files))
    .replace('__ASSET_DIGESTS__', JSON.stringify(digests))
    .replace('__RELEASE__', JSON.stringify(version))
    .replace('__VERSION__', JSON.stringify(name))
  // A partial deployment can return a successful response containing outdated bytes.
  if (damaged) content[script] = 'document.title = "Incompatible script"'
  return content
}

test('a damaged offline update rolls back and a complete update waits for the last reader tab', async ({
  page,
  context,
}) => {
  test.setTimeout(75_000)
  const template = await readFile(new URL('../../scripts/offline-worker.js', import.meta.url), 'utf8')
  let data = release(template, 'first')
  let unavailable = false
  const server = createServer((req, res) => {
    const path = req.url || ''
    res.setHeader('Cache-Control', 'no-store')
    if (path === '/observer')
      return res
        .writeHead(200, { 'Content-Type': 'text/html' })
        .end('<!doctype html><title>Observer</title>')
    if (unavailable || !Object.hasOwn(data, path)) return res.writeHead(503).end()
    const type = path === index ? 'text/html' : path === stylesheet ? 'text/css' : 'text/javascript'
    res.writeHead(200, { 'Content-Type': type }).end(data[path])
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('Loopback address unavailable')
    const origin = 'http://127.0.0.1:' + address.port
    await page.goto(origin + '/observer')
    await page.evaluate(async (scope) => {
      await caches.open('unrelated')
      await navigator.serviceWorker.register('/sw.js', { scope, updateViaCache: 'none' })
    }, scope)
    const status = () =>
      page.evaluate(async (scope) => {
        const reg = await navigator.serviceWorker.getRegistration(scope)
        const keys = (await caches.keys()).sort()
        return { active: reg?.active?.state, waiting: !!reg?.waiting, keys }
      }, scope)
    const first = { active: 'activated', waiting: false, keys: ['lumen-static-first', 'unrelated'] }
    await expect.poll(status, { timeout: 15000 }).toEqual(first)

    const update = () =>
      page.evaluate(async (scope) => {
        const registration = await navigator.serviceWorker.getRegistration(scope)
        if (!registration) throw Error('Offline registration missing')
        return new Promise<string>((resolve, reject) => {
          registration.addEventListener(
            'updatefound',
            () => {
              const worker = registration.installing
              if (!worker) return reject(Error('Update did not start'))
              const check = () => {
                if (worker.state !== 'installing') resolve(worker.state)
              }
              worker.addEventListener('statechange', check)
              check()
            },
            { once: true },
          )
          registration.update().catch(reject)
        })
      }, scope)
    const reader = await context.newPage()
    await reader.goto(origin + index)
    await expect(reader).toHaveTitle('Reader first')
    data = release(template, 'broken', true)
    expect(await update()).toBe('redundant')
    await expect.poll(status).toEqual(first)
    unavailable = true
    await reader.reload()
    await expect(reader).toHaveTitle('Reader first')

    unavailable = false
    // An older launcher can return a valid but stale app after a restart.
    // It must not replace the newer offline copy when the last tab closes.
    data = release(template, 'older', false, '2.9.9')
    expect(await update()).toBe('redundant')
    await expect.poll(status).toEqual(first)
    data = release(template, 'second', false, '2.10.1')
    expect(await update()).toBe('installed')
    await expect.poll(status).toEqual({
      ...first,
      waiting: true,
      keys: ['lumen-static-first', 'lumen-static-second', 'unrelated'],
    })
    unavailable = true
    expect(await reader.evaluate(async (path) => (await fetch(path)).text(), script)).toContain(
      'Reader first',
    )
    await reader.close()
    await expect
      .poll(status, { timeout: 15000 })
      .toEqual({ ...first, keys: ['lumen-static-second', 'unrelated'] })
    const reopened = await context.newPage()
    await reopened.goto(origin + index)
    await expect(reopened).toHaveTitle('Reader second')
    await reopened.close()
  } finally {
    server.close()
    server.closeAllConnections()
  }
})
