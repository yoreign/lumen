// node --test tests/check-local.mjs
// Test a small fake download on an ephemeral port, away from the learner's origin.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { serve } from './local-server.mjs'

function fixture(t) {
  mkdirSync('.cache', { recursive: true })
  const dir = mkdtempSync('.cache/Lumen portable ')
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const script = join(dir, 'scripts', 'check-local.mjs')
  const dist = join(dir, 'dist')
  mkdirSync(join(dir, 'scripts'))
  mkdirSync(dist)
  copyFileSync('scripts/check-local.mjs', script)
  copyFileSync('scripts/update-store.mjs', join(dir, 'scripts', 'update-store.mjs'))
  copyFileSync('scripts/update-bundle.mjs', join(dir, 'scripts', 'update-bundle.mjs'))
  function build(module = 'export {}', omit) {
    const files = {
      '/index.html': '<title>Lumen</title>',
      '/appearance.js': '/* initial appearance */',
      '/assets/index.js': module,
      '/pdfjs/cmaps/78-EUC-H.bcmap': 'cmap',
      '/pdfjs/iccs/CGATS001Compat-v2-micro.icc': 'icc',
      '/pdfjs/standard_fonts/LiberationSans-Regular.ttf': 'font',
      '/pdfjs/wasm/openjpeg.wasm': 'jpeg',
      '/ocr/tesseract-core-lstm.js': 'ocr',
      '/ocr/tesseract-core-lstm.wasm': 'wasm',
      '/ocr/eng.bin': 'eng',
      '/potion-en-v1.bin': 'model',
      '/moonlight.webp': 'art',
      '/moonlight.svg': 'icon',
    }
    const manifest = {}
    for (const [path, data] of Object.entries(files)) {
      if (path === omit) continue
      mkdirSync(dirname(join(dist, path)), { recursive: true })
      writeFileSync(join(dist, path), data)
      manifest[path] = createHash('sha256').update(data).digest('base64')
    }
    writeFileSync(join(dist, 'sw.js'), 'const expected = ' + JSON.stringify(manifest) + '\n')
  }
  function check(status, ...args) {
    const run = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 15000 })
    assert.equal(run.status, status, run.error?.message || run.stderr || run.stdout)
    return run.stdout + run.stderr
  }
  return { dist, build, check }
}

test('preflight finds missing, altered and unexpected files from outside the app folder', (t) => {
  const { dist, build, check } = fixture(t)
  assert.match(check(1), /Missing dist\/sw.js/)
  writeFileSync(join(dist, 'sw.js'), 'const expected = {invalid}\n')
  assert.match(check(1), /Invalid offline file list/)
  build()
  assert.match(check(0), /Verified 13 app files/)
  assert.match(check(1, '--running', 'https://example.invalid/'), /Usage/)
  const file = join(dist, 'assets', 'index.js')
  rmSync(file)
  assert.match(check(1), /Missing files/)
  writeFileSync(file, 'broken')
  assert.match(check(1), /Changed file/)
  build()
  writeFileSync(join(dist, 'private.lumen'), 'private content')
  const failure = check(1)
  assert.match(failure, /Unexpected file/)
  assert.doesNotMatch(failure, /private/)
})

test('preflight rejects incomplete builds even when every listed file is correct', (t) => {
  for (const asset of [
    '/pdfjs/wasm/openjpeg.wasm',
    '/ocr/eng.bin',
    '/potion-en-v1.bin',
    '/moonlight.webp',
  ]) {
    const { build, check } = fixture(t)
    build(undefined, asset)
    assert.ok(check(1).includes('Missing required asset ' + asset))
  }
})

test('the running check detects a stale server even when the home page is unchanged', async (t) => {
  const { dist, build, check } = fixture(t)
  build()
  const server = await serve(dist)
  const port = new URL(server.origin).port
  try {
    assert.match(check(0, '--running', port), /match this build/)
    build('export const version = 2')
    assert.match(check(1, '--running', port), /does not match this build/)
  } finally {
    await server.stop()
  }
  assert.match(check(1, '--running', port), /Cannot verify/)
})
