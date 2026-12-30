// Static by default. Explicit --codex adds four bounded, loopback-only study tasks.
import { createServer } from 'node:http'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const option = (name, initial) => {
  const i = process.argv.indexOf(name)
  return i < 0 ? initial : process.argv[i + 1]
}
const host = option('--host', '127.0.0.1')
const enabled = process.argv.includes('--codex')
if (enabled && host !== '127.0.0.1') throw Error('Codex requires the 127.0.0.1 loopback address.')
const codex = enabled ? (await import('./scripts/codex.mjs')).handleCodex : undefined
const port = Number(option('--port', '4173'))
const folder = join(dirname(fileURLToPath(import.meta.url)), option('--dir', 'dist'))
if (!existsSync(join(folder, 'index.html'))) {
  console.error('Extract all of Lumen-local.zip. In source, run npm run build first.')
  process.exit(1)
}
const contentTypes = {
  '.pdf': 'application/pdf',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
}
const files = new Map()
for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue
  const path = join(entry.parentPath, entry.name)
  const name = '/' + relative(folder, path).replaceAll('\\', '/')
  const data = readFileSync(path)
  const mime = contentTypes[extname(name)] ?? 'application/octet-stream'
  files.set(name, {
    mime,
    data,
    gzip: data.length > 1024 && mime.startsWith('text/') ? gzipSync(data) : null,
  })
}
if (!files.has('/index.html')) throw Error('Build Lumen before starting the server.')
const server = createServer((request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'no-referrer')
  if (codex) response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; worker-src 'self' blob:; connect-src 'self' blob:",
  )
  if (request.url.startsWith('/api/codex')) {
    if (codex) return void codex(request, response)
    if (request.method === 'GET' && request.url === '/api/codex') {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      response.end(JSON.stringify({ status: 'disabled' }))
      return
    }
    response.writeHead(404, { 'Cache-Control': 'no-store' }).end()
    return
  }
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  let requested
  try {
    requested = decodeURIComponent(request.url.split('?')[0])
  } catch {
    response.writeHead(400).end()
    return
  }
  const asset = files.get(requested === '/' ? '/index.html' : requested)
  if (!asset) {
    response.writeHead(404).end()
    return
  }
  const zip = asset.gzip && /\bgzip\b/.test(request.headers['accept-encoding'] || '')
  const bytes = zip ? asset.gzip : asset.data
  if (zip) response.setHeader('Content-Encoding', 'gzip')
  response.writeHead(200, {
    'Content-Type': asset.mime,
    'Content-Length': bytes.length,
    Vary: 'Accept-Encoding',
    'Cache-Control': requested.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'no-cache',
  })
  response.end(request.method === 'HEAD' ? undefined : bytes)
})
server.on('error', (e) => {
  console.error(
    e.code === 'EADDRINUSE'
      ? 'Port ' + port + ' is in use. Check which app is running. Leave unfamiliar processes alone.'
      : e.message,
  )
  process.exitCode = 1
})
server.listen(port, host, () => {
  const url = 'http://' + host + ':' + server.address().port + '/'
  console.log('Lumen is ready at ' + url)
  if (codex) console.log('Codex is enabled. Check the ChatGPT connection in Settings.')
  if (host === '127.0.0.1') {
    console.log('Try Moonlight at ' + url + '?theme=moonlight')
    console.log('Open the study guide at ' + url + '#tour')
    console.log('Keep this window open. Press Ctrl+C to stop.')
    console.log('Use the same address and browser profile each time.')
  }
})
