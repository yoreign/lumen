import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { posix } from 'node:path'
import { zipSync, unzipSync } from 'fflate'
import { fromMarkdown } from 'mdast-util-from-markdown'

// An extracted source archive carries its original file list, so rebuilding
// it never involves globbing a working directory, browser profiles or caches.
const list = 'scripts/source-files.json'
const launch = ['launch/Start Lumen.cmd', 'launch/Start Lumen.command', 'launch/START HERE.txt']
const shared = new Set([
  'CHECKLIST.md',
  'LOCAL-SETUP.md',
  'PLAN.md',
  'README.md',
  'THIRD-PARTY.txt',
  'output/pdf/lake-feedback.pdf',
  'output/pdf/lumen-keyboard-guide.pdf',
  'output/pdf/lumen-2.4-upgrade.pdf',
  'serve.mjs',
  'scripts/codex.mjs',
  'scripts/check-local.mjs',
  'scripts/update-bundle.mjs',
  'scripts/update-store.mjs',
  'scripts/updates.mjs',
  'launch/serve.py',
  'launch/updates.py',
])
const roots = new Set([
  '.gitattributes',
  '.github/workflows/stage-release.yml',
  '.gitignore',
  '.prettierrc.json',
  'index.html',
  'public/appearance.js',
  'docs/moonlight.webp',
  'docs/joined-passages.png',
  'package-lock.json',
  'public/potion-en-v1.bin',
  'package.json',
  'playwright.config.ts',
  'playwright.engines.ts',
  'tsconfig.json',
  'vite.config.ts',
  ...shared,
  ...launch,
])
const content =
  /^(docs\/.+\.md|public\/[\w.-]+\.(png|webp|svg|webmanifest)|src\/.+\.(tsx?|css)|scripts\/.+\.(m?js|py|txt|html)|tests\/.+\.(tsx?|mjs|md|apkg|py))$/

function read(path) {
  let prefix = ''
  for (const part of path.split('/')) {
    const knownRoot = !prefix && (roots.has(part) || part === '.github')
    assert(/^[\w-][\w. -]*$/.test(part) || knownRoot, 'Invalid file name: ' + path)
    prefix += (prefix ? '/' : '') + part
    assert(!lstatSync(prefix).isSymbolicLink(), 'Linked paths are not release files: ' + path)
  }
  assert(lstatSync(path).isFile(), 'Expected a regular file: ' + path)
  return new Uint8Array(readFileSync(path))
}

const tracked = existsSync('.git')
  ? execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
      .split('\0')
      .filter((p) => p && p !== list)
  : JSON.parse(new TextDecoder().decode(read(list)))
assert(Array.isArray(tracked) && new Set(tracked).size === tracked.length)
const source = new Map()
for (const path of tracked.sort()) {
  assert(roots.has(path) || content.test(path), 'Review this unexpected source path: ' + path)
  let data = read(path)
  if (launch.includes(path)) {
    // Support both Windows and POSIX checkouts regardless of core.autocrlf.
    const newline = path.endsWith('.cmd') ? '\r\n' : '\n'
    data = new TextEncoder().encode(new TextDecoder().decode(data).replace(/\r?\n/g, newline))
  }
  source.set(path, data)
}
for (const path of [
  'package-lock.json',
  'src/main.tsx',
  'serve.mjs',
  'scripts/codex.mjs',
  'launch/serve.py',
  'launch/updates.py',
  'scripts/check-local.mjs',
  'scripts/update-bundle.mjs',
  'scripts/update-store.mjs',
  'scripts/updates.mjs',
  'LOCAL-SETUP.md',
  'docs/local-codex.md',
  'docs/portable.md',
  ...launch,
])
  assert(source.has(path), 'Missing source file: ' + path)
source.set(list, new TextEncoder().encode(JSON.stringify(tracked, null, 2) + '\n'))

const portable = new Map()
for (const [path, bytes] of source) {
  if (launch.includes(path)) portable.set(path.slice('launch/'.length), bytes)
  else if (shared.has(path) || path.startsWith('docs/')) portable.set(path, bytes)
}

// Vite already records the exact asset paths and hashes in the offline worker.
// Use those bytes and skip unrelated files left in the output directory.
const worker = read('dist/sw.js')
const encoded = new TextDecoder().decode(worker).match(/^const expected = (\{.*\})$/m)
assert(encoded, 'Build Lumen first to generate the offline file list.')
portable.set('dist/sw.js', worker)
for (const [path, digest] of Object.entries(JSON.parse(encoded[1]))) {
  assert(path.startsWith('/'))
  assert(
    path === '/index.html' ||
      source.has('public' + path) ||
      /^\/assets\/[\w.-]+\.(m?js|css|pdf|woff2?|ttf|wasm|png|svg|webp)$/.test(path) ||
      /^\/ocr\/(eng\.bin|tesseract-core-lstm\.(js|wasm))$/.test(path) ||
      (path.startsWith('/pdfjs/') && existsSync('node_modules/pdfjs-dist/' + path.slice(7))),
    'Review this unexpected build asset: ' + path,
  )
  const bytes = read('dist' + path)
  assert.equal(
    createHash('sha256').update(bytes).digest('base64'),
    digest,
    'Rebuild this changed asset: ' + path,
  )
  portable.set('dist' + path, bytes)
}
assert(portable.has('dist/index.html') && portable.has('dist/icon-512.png'))

// Check local documentation links against archive contents. Only the portable
// edition needs plain source references in place of links to developer files.
for (const [path, bytes] of source) {
  if (!path.endsWith('.md')) continue
  const original = new TextDecoder().decode(bytes)
  let local = original
  function visit(node) {
    // Work backwards so each replacement keeps earlier Markdown offsets intact.
    for (const child of node.children?.toReversed() ?? []) visit(child)
    if (!node.url || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(node.url)) return
    const [relative] = node.url.split(/[?#]/)
    if (!relative) return
    const target = posix.join(posix.dirname(path), decodeURIComponent(relative))
    assert(source.has(target), 'Missing source link in ' + path + ': ' + target)
    if (!portable.has(path) || portable.has(target)) return
    assert.equal(node.type, 'link', 'Missing portable asset in ' + path + ': ' + target)
    const { start, end } = node.position
    const label = original.slice(
      start.offset + 1,
      node.children.at(-1)?.position.end.offset ?? start.offset + 1,
    )
    local =
      local.slice(0, start.offset) + label + ' (`Lumen-source/' + target + '`)' + local.slice(end.offset)
  }
  visit(fromMarkdown(original))
  if (local !== original) portable.set(path, new TextEncoder().encode(local))
}

mkdirSync('release', { recursive: true })
// Reproduce all three ZIPs on a second machine without relying on its clock.
// ZIP stores local time without a zone. Normalize only this packaging process.
const epoch = process.env.SOURCE_DATE_EPOCH
// Reproducible builders may use Unix time zero. ZIP dates start in 1980.
const mtime = epoch === undefined ? undefined : Math.max(Date.UTC(1980, 0, 1), Number(epoch) * 1000)
if (mtime !== undefined) {
  assert(/^\d+$/.test(epoch) && Number.isSafeInteger(mtime), 'Invalid SOURCE_DATE_EPOCH')
  process.env.TZ = 'UTC'
}
function pack(name, files) {
  const entries = {}
  for (const [path, bytes] of files) {
    const mode = path.endsWith('.command') ? 0o100755 : 0o100644
    entries[name + '/' + path] = [bytes, { os: 3, attrs: mode << 16 }]
  }
  const outfile = 'release/' + name + '.zip'
  const bytes = zipSync(entries, { level: 6, mtime })
  writeFileSync(outfile, bytes)
  const verify = unzipSync(readFileSync(outfile))
  assert.equal(Object.keys(verify).length, files.size)
  for (const [path, data] of files) assert.deepEqual(verify[name + '/' + path], data)
  console.log(outfile, files.size + ' files, ' + (bytes.length / 1048576).toFixed(1) + ' MiB, verified')
}
pack('Lumen-local', portable)
pack('Lumen-source', source)

// Keep the handoff inspectable in one extraction. Use the same validated
// bytes as the two independent editions, including platform launchers.
const instructions = new TextDecoder()
  .decode(source.get('LOCAL-SETUP.md'))
  .replaceAll('](docs/', '](Lumen-local/docs/')
const kit = new Map([['START HERE.md', new TextEncoder().encode(instructions)]])
for (const [dir, files] of [
  ['Lumen-local', portable],
  ['Lumen-source', source],
]) {
  for (const [path, bytes] of files) kit.set(dir + '/' + path, bytes)
}
pack('Lumen-Codex', kit)

// Use only the reviewed static files that went into the portable archive.
if (process.argv.includes('--update')) {
  const { assetName, packUpdate, digest } = await import('./update-bundle.mjs')
  const files = new Map(
    [...portable].filter(([p]) => p.startsWith('dist/')).map(([path, bytes]) => [path.slice(4), bytes]),
  )
  const { version } = JSON.parse(new TextDecoder().decode(source.get('package.json')))
  const update = packUpdate(files, version)
  const name = 'release/' + assetName
  writeFileSync(name, update)
  const actual = readFileSync(name)
  assert.deepEqual(actual, update)
  console.log(
    name,
    version,
    files.size + ' files, ' + (actual.length / 1048576).toFixed(1) + ' MiB, verified',
    'sha256:' + digest(actual),
  )
}
