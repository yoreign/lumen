// Read-only preflight for the production and portable editions. This never
// opens a browser, touches a profile, starts a server or follows redirects.
import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../dist', import.meta.url))
const read = (file) => readFileSync(join(root, file))
const repair = 'Extract a fresh portable copy or run npm run build in the source folder.'
// A build can have a self-consistent manifest and still lack an entire feature.
// Require a sample from every PDF.js data folder and the standalone models/art.
const required = [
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

function checkFiles() {
  if (!lstatSync(root, { throwIfNoEntry: false })?.isDirectory())
    throw Error('Expected a regular dist folder. ' + repair)
  const worker = join(root, 'sw.js')
  if (!lstatSync(worker, { throwIfNoEntry: false })?.isFile())
    throw Error('Missing dist/sw.js. ' + repair)
  const match = read('sw.js')
    .toString()
    .match(/^const expected = (\{.*\})$/m)
  if (!match) throw Error('Missing offline file list. ' + repair)
  let expected
  try {
    expected = new Map(Object.entries(JSON.parse(match[1])))
  } catch {
    throw Error('Invalid offline file list. ' + repair)
  }
  for (const path of required)
    if (!expected.has(path)) throw Error('Missing required asset ' + path + '. ' + repair)
  const total = expected.size
  // Walk the directory instead of treating manifest keys as filesystem paths.
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue
    const file = relative(root, join(entry.parentPath, entry.name))
    if (file === 'sw.js') continue
    const path = '/' + file.replaceAll('\\', '/')
    if (!entry.isFile() || !expected.has(path))
      throw Error('Unexpected file inside dist. Keep personal files elsewhere. ' + repair)
    if (createHash('sha256').update(read(file)).digest('base64') !== expected.get(path))
      throw Error('Changed file in dist. ' + repair)
    expected.delete(path)
  }
  if (expected.size) throw Error('Missing files in dist. ' + repair)
  console.log('Verified ' + total + ' app files against the offline file list.')
}

async function checkServer(port) {
  const origin = 'http://127.0.0.1:' + port
  for (const path of ['/', '/sw.js']) {
    const expected = read(path === '/' ? 'index.html' : 'sw.js')
    const response = await fetch(origin + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { 'Accept-Encoding': 'identity' },
    }).catch(() => {
      throw Error('Cannot verify ' + origin + path + '. Check the server terminal and address.')
    })
    if (
      response.status !== 200 ||
      Number(response.headers.get('content-length')) !== expected.length ||
      !expected.equals(new Uint8Array(await response.arrayBuffer()))
    )
      throw Error(
        'The server at ' + origin + ' does not match this build. Check which server is running.',
      )
  }
  console.log('The page and offline worker at ' + origin + '/ match this build.')
}

try {
  const args = process.argv.slice(2)
  const port = Number(args[1] ?? 4173)
  if (
    (args.length && args[0] !== '--running') ||
    args.length > 2 ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw Error('Usage: node scripts/check-local.mjs [--running [port]]')
  checkFiles()
  if (args.length) await checkServer(port)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
