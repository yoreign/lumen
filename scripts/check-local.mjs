// Read-only preflight for the production and portable editions. This never
// opens a browser, touches a profile, starts a server or follows redirects.
import { installed } from './update-store.mjs'
import { buildInfo, required } from './update-bundle.mjs'
import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../dist', import.meta.url))
const read = (file) => readFileSync(join(root, file))
const repair = 'Extract a fresh portable copy or run npm run build in the source folder.'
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

async function checkServer(port, active) {
  const origin = 'http://127.0.0.1:' + port
  for (const path of ['/', '/sw.js']) {
    const name = path === '/' ? '/index.html' : path
    const expected = active?.files?.get(name) ?? read(name)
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
  const base = buildInfo(read('index.html'), read('sw.js'))
  const active = base && installed(join(root, '..'), base)
  if (active?.recovered) console.warn('An unreadable update was ignored. Check for updates in Settings.')
  if (active?.files) console.log('Verified installed Lumen update ' + active.version + '.')
  if (args.length) await checkServer(port, active)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
