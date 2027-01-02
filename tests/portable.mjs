// Standalone Linux/macOS smoke check: node --test tests/portable.mjs
// Uses only scratch fixtures under .cache/packaging. No browser is opened.
import { strict as assert } from 'node:assert'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { after, before, test } from 'node:test'
import { unzipSync } from 'fflate'

const scratch = resolve('.cache/packaging')
mkdirSync(scratch, { recursive: true })
const root = mkdtempSync(join(scratch, 'Lumen test space '))
const local = join(root, 'Lumen-local')
const source = join(root, 'Lumen-source')
const run = (cwd, command, ...args) =>
  execFileSync(command, args, { cwd, encoding: 'utf8', stdio: 'pipe', timeout: 15000 })
const build = (cwd) => run(cwd, process.execPath, 'scripts/package.mjs')
const unpack = (cwd, name) => unzipSync(readFileSync(join(cwd, 'release', name + '.zip')))
function write(path, data) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, data)
}

before(() => {
  for (const path of [
    'scripts/package.mjs',
    'scripts/codex.mjs',
    'scripts/check-local.mjs',
    'scripts/update-bundle.mjs',
    'scripts/update-store.mjs',
    'scripts/updates.mjs',
    'LOCAL-SETUP.md',
    'launch/Start Lumen.cmd',
    'launch/Start Lumen.command',
    'launch/START HERE.txt',
    'launch/serve.py',
    'launch/updates.py',
    'serve.mjs',
  ])
    cpSync(path, join(root, path))
  for (const path of [
    'docs/portable.md',
    'docs/local-codex.md',
    'docs/upgrade-2.4.md',
    'output/pdf/lake-feedback.pdf',
    'output/pdf/lumen-keyboard-guide.pdf',
    'output/pdf/lumen-2.4-upgrade.pdf',
    'README.md',
    'src/main.tsx',
    'package-lock.json',
    'public/icon-512.png',
  ])
    write(join(root, path), 'fixture')
  run(root, 'git', 'init', '-q')
  run(root, 'git', 'add', '--', '.')
  const assets = {
    '/index.html': '<title>Local study</title>',
    '/assets/worker-A1b2c3D4.mjs': 'export {}',
    '/assets/study-A1b2c3D4.wasm': 'bytes',
    '/icon-512.png': 'fixture',
  }
  const expected = {}
  for (const [path, data] of Object.entries(assets)) {
    write(join(root, 'dist', path), data)
    expected[path] = createHash('sha256').update(data).digest('base64')
  }
  write(join(root, 'dist/sw.js'), 'const expected = ' + JSON.stringify(expected) + '\n')
  for (const path of [
    'library.lumen',
    'docs/private.md',
    'dist/extra.txt',
    'src/personal.ts',
    '.cache/trace.txt',
  ])
    write(join(root, path), 'must stay private')
  build(root)
  for (const name of ['Lumen-source', 'Lumen-local', 'Lumen-Codex'])
    run(root, 'unzip', '-q', 'release/' + name + '.zip')
})
after(() => rmSync(root, { recursive: true, force: true }))

test('portable archive keeps the launchers executable and omits working files', () => {
  const files = unpack(root, 'Lumen-local')
  for (const path of [
    'launch/serve.py',
    'launch/updates.py',
    'Start Lumen.command',
    'Start Lumen.cmd',
    'START HERE.txt',
    'scripts/codex.mjs',
    'scripts/check-local.mjs',
    'scripts/update-bundle.mjs',
    'scripts/update-store.mjs',
    'scripts/updates.mjs',
    'LOCAL-SETUP.md',
    'docs/local-codex.md',
    'docs/portable.md',
    'output/pdf/lake-feedback.pdf',
    'output/pdf/lumen-keyboard-guide.pdf',
    'output/pdf/lumen-2.4-upgrade.pdf',
  ])
    assert.ok(files['Lumen-local/' + path], path)
  assert.ok(statSync(join(local, 'Start Lumen.command')).mode & 0o100)
  assert.ok(statSync(join(source, 'launch/Start Lumen.command')).mode & 0o100)
  assert.doesNotMatch(readFileSync(join(local, 'Start Lumen.cmd'), 'utf8'), /(^|[^\r])\n/)
  assert.doesNotMatch(readFileSync(join(local, 'Start Lumen.command'), 'utf8'), /\r/)
  assert(!Object.keys(files).some((path) => /extra|private|\.lumen|\.cache|\/src\//.test(path)))
})

test('Codex needs one extraction for setup, the runnable edition and matching source', () => {
  const kit = join(root, 'Lumen-Codex')
  const combined = unpack(root, 'Lumen-Codex')
  const editions = { ...unpack(root, 'Lumen-local'), ...unpack(root, 'Lumen-source') }
  assert.equal(Object.keys(combined).length, Object.keys(editions).length + 1)
  for (const [path, bytes] of Object.entries(editions))
    assert.deepEqual(combined['Lumen-Codex/' + path], bytes, path)
  const instructions = readFileSync(join(kit, 'START HERE.md'), 'utf8')
  assert.match(instructions, /\(Lumen-local\/docs\/local-codex\.md\)/)
  assert.match(instructions, /\(Lumen-local\/docs\/upgrade-2\.4\.md\)/)
  assert.doesNotMatch(instructions, /\]\(docs\//)
  assert.ok(statSync(join(kit, 'Lumen-local/Start Lumen.command')).mode & 0o100)
})

test('an extracted source rebuild uses its file list without Git or untracked files', () => {
  cpSync(join(root, 'dist'), join(source, 'dist'), { recursive: true })
  write(join(source, 'src/secret.ts'), 'unlisted')
  build(source)
  for (const name of ['Lumen-source', 'Lumen-local', 'Lumen-Codex'])
    assert.deepEqual(unpack(source, name), unpack(root, name))
  write(join(source, 'dist/index.html'), 'changed')
  assert.throws(() => build(source), /Rebuild this changed asset/)
  write(join(source, 'dist/index.html'), '<title>Local study</title>')
  const list = join(source, 'scripts/source-files.json')
  const paths = JSON.parse(readFileSync(list, 'utf8'))
  symlinkSync(join(root, 'library.lumen'), join(source, 'src/linked.ts'))
  write(list, JSON.stringify([...paths, 'src/linked.ts']))
  assert.throws(() => build(source), /Linked paths/)
  write(list, JSON.stringify([...paths, 'src/../private.ts']))
  assert.throws(() => build(source), /Invalid file name/)
})

test('the same release timestamp produces identical archive bytes in different time zones', () => {
  function rebuild(TZ, epoch = '1798872497') {
    execFileSync(process.execPath, ['scripts/package.mjs'], {
      cwd: root,
      env: { ...process.env, TZ, SOURCE_DATE_EPOCH: epoch },
      timeout: 15000,
    })
    return ['Lumen-source', 'Lumen-local', 'Lumen-Codex'].map((name) =>
      readFileSync(join(root, 'release', name + '.zip')),
    )
  }
  assert.deepEqual(rebuild('Pacific/Honolulu'), rebuild('Asia/Tokyo'))
  assert.deepEqual(rebuild('UTC', '0'), rebuild('UTC', '315532800'))
})

for (const python of [false, true])
  test(
    'start, refuse a busy port and restart with ' + (python ? 'Python' : 'Node'),
    { timeout: 30000 },
    async () => {
      const port = python ? 4217 : 4216
      const script = join(local, 'Start Lumen.command')
      const base = 'http://127.0.0.1:' + port
      const env = { ...process.env, PATH: join(root, python ? 'python only' : 'node only') }
      // Never take the user's normal port. Only rewrite this tiny extracted fixture.
      const server = join(local, python ? 'launch/serve.py' : 'serve.mjs')
      const text = readFileSync(server, 'utf8')
      assert.equal(text.split('4173').length, 2)
      write(server, text.replace('4173', String(port)))
      mkdirSync(env.PATH)
      symlinkSync(run(root, 'which', 'dirname').trim(), join(env.PATH, 'dirname'))
      if (python) symlinkSync(run(root, 'which', 'python3').trim(), join(env.PATH, 'python3'))
      else symlinkSync(process.execPath, join(env.PATH, 'node'))
      for (const restart of [false, true]) {
        const proc = spawn(script, [], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
        const stopped = once(proc, 'close')
        try {
          const lines = createInterface({ input: proc.stdout })
          let error = ''
          proc.stderr.on('data', (chunk) => {
            error += chunk
          })
          const [ready] = await Promise.race([once(lines, 'line'), stopped])
          assert.equal(ready, 'Lumen is ready at ' + base + '/', error)
          const home = await fetch(base + '/?guide=1')
          assert.equal(await home.text(), '<title>Local study</title>')
          assert.equal(home.headers.get('x-content-type-options'), 'nosniff')
          assert.match(home.headers.get('content-security-policy'), /wasm-unsafe-eval/)
          assert.equal((await fetch(base + '/serve.mjs')).status, 404)
          const status = await fetch(base + '/api/updates', { headers: { 'X-Lumen-Update': '1' } })
          assert.equal(status.status, 204)
          assert.equal(status.headers.get('cache-control'), 'no-store')
          assert.equal((await fetch(base + '/api/updates/install', { method: 'POST' })).status, 404)
          const worker = await fetch(base + '/assets/worker-A1b2c3D4.mjs', { method: 'HEAD' })
          assert.match(worker.headers.get('content-type'), /^text\/javascript/)
          const wasm = await fetch(base + '/assets/study-A1b2c3D4.wasm')
          assert.equal(wasm.headers.get('content-type'), 'application/wasm')
          if (!restart) {
            const second = spawnSync(script, [], { cwd: root, env, encoding: 'utf8', timeout: 8000 })
            assert.equal(second.status, 1, second.stderr)
            assert.match(second.stderr, new RegExp('Port ' + port))
            assert(!second.stdout.includes('Lumen is ready'))
          }
        } finally {
          proc.kill('SIGTERM')
          await stopped
        }
      }
    },
  )
