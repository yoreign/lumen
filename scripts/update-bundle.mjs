// Portable app updates contain only the same in-memory static files served by
// Lumen. No entry is ever extracted to a path or executed by the launcher.
import { createHash } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'

export const assetName = 'Lumen-update-v1.gz'
export const maxDownload = 32 * 1024 * 1024
const maxExpanded = 64 * 1024 * 1024
const signature = 'LUMEN-STATIC-1'
export const digest = (data) => createHash('sha256').update(data).digest('hex')
export const validVersion = (value) =>
  typeof value === 'string' && /^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(value)

export function newer(a, b) {
  if (!validVersion(a) || !validVersion(b)) return false
  const parts = b.split('.')
  for (const [i, n] of a.split('.').entries()) if (n !== parts[i]) return Number(n) > Number(parts[i])
  return false
}

export function buildInfo(index, worker) {
  const version = index?.toString().match(/<meta name="lumen-version" content="([^"]+)"/)?.[1]
  const build = worker?.toString().match(/^const cacheName = 'lumen-static-' \+ "([a-f0-9]{18})"$/m)?.[1]
  return build && validVersion(version) ? { version, build } : null
}

export const required = [
  '/index.html',
  '/appearance.js',
  '/pdfjs/cmaps/78-EUC-H.bcmap',
  '/pdfjs/iccs/CGATS001Compat-v2-micro.icc',
  '/pdfjs/standard_fonts/LiberationSans-Regular.ttf',
  '/pdfjs/wasm/openjpeg.wasm',
  '/ocr/tesseract-core-lstm.js',
  '/ocr/tesseract-core-lstm.wasm',
  '/ocr/eng.bin',
  '/potion-en-v1.bin',
  '/moonlight.webp',
  '/moonlight.svg',
]

function verify(test) {
  if (!test) throw Error('Invalid or incomplete Lumen update.')
}

function checkFiles(files) {
  const index = files.get('/index.html')
  const sw = files.get('/sw.js')
  const info = buildInfo(index, sw)
  verify(info && required.every((name) => files.has(name)))
  const html = index.toString()
  verify(/<script [^>]*src="\/assets\/[^"]+\.js"/.test(html))
  for (const [, url] of html.matchAll(/(?:src|href)="(\/[^"]*)"/g)) verify(files.has(url))
  const worker = sw.toString()
  const hashes = JSON.parse(worker.match(/^const expected = (\{.*\})$/m)?.[1])
  const paths = JSON.parse(worker.match(/^const assets = (\[.*\])$/m)?.[1])
  verify(Array.isArray(paths) && paths.length === files.size - 1 && new Set(paths).size === paths.length)
  verify(Object.keys(hashes).length === paths.length)
  for (const path of paths) {
    verify(path !== '/sw.js' && files.has(path))
    verify(createHash('sha256').update(files.get(path)).digest('base64') === hashes[path])
  }
  return info
}

// A short, bounded ASCII directory followed by the file bytes, in order.
// A flat format lets both launchers validate the entire set before switching.
export function unpack(data) {
  verify(data.length > 0 && data.length <= maxDownload)
  const raw = gunzipSync(data, { maxOutputLength: maxExpanded })
  const end = raw.indexOf('\n\n')
  verify(end > 0 && end <= 512 * 1024)
  const [magic, ...rows] = raw.toString('latin1', 0, end).split('\n')
  verify(magic === signature && rows.length <= 4096)
  let offset = end + 2
  const files = new Map()
  for (const row of rows) {
    verify(row.length <= 270)
    const entry = row.match(/^((?:\/[\w-][\w.-]*)+) ([1-9]\d{0,7})$/)
    verify(entry && !files.has(entry[1]) && !entry[1].startsWith('/api/'))
    const next = offset + Number(entry[2])
    verify(next <= raw.length)
    files.set(entry[1], raw.subarray(offset, next))
    offset = next
  }
  verify(offset === raw.length)
  return { ...checkFiles(files), files }
}

export function packUpdate(files, version) {
  const directory = [signature, ...Array.from(files, ([name, bytes]) => name + ' ' + bytes.length)]
  const raw = Buffer.concat([Buffer.from(directory.join('\n') + '\n\n'), ...files.values()])
  verify(raw.length <= maxExpanded)
  const data = gzipSync(raw, { level: 9 })
  const decoded = unpack(data)
  verify(decoded.version === version && decoded.files.size === files.size)
  for (const [path, value] of files) verify(decoded.files.get(path)?.equals(value))
  return data
}
