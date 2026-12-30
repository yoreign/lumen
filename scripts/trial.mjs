import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, extname } from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const target = process.argv[2] ?? 'release/Lumen-trial.html'
const result = await build({
  configFile: false,
  plugins: [react()],
  logLevel: 'warn',
  // A downloaded file can have an opaque origin that rejects module workers
  // even for its own blobs. Bundle the prebuilt PDF module as a classic worker
  // alongside Lumen's other self-contained workers for this edition only.
  resolve: {
    alias: {
      'pdfjs-dist/build/pdf.worker.min.mjs?url': 'pdfjs-dist/build/pdf.worker.min.mjs?worker&url',
    },
  },
  worker: { format: 'iife' },
  define: {
    'import.meta.env.LUMEN_TRIAL': JSON.stringify('1'),
    'import.meta.env.LUMEN_VERSION': JSON.stringify(version),
  },
  experimental: {
    renderBuiltUrl(name, context) {
      return context.hostType === 'js'
        ? { runtime: 'globalThis.lumenTrialFile(' + JSON.stringify(name) + ')' }
        : '/' + name
    },
  },
  build: {
    write: false,
    copyPublicDir: false,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2400,
    rolldownOptions: {
      input: 'src/trial/start.ts',
      output: { codeSplitting: false },
    },
  },
})

const assets = []
const types = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
}
function add(name, content) {
  assert(!assets.some(([key]) => key === name), 'Duplicate asset ' + name)
  const type = types[extname(name)] ?? 'application/octet-stream'
  assets.push([name, type, Buffer.from(content).toString('base64')])
}

let app, styles
for (const item of result.output) {
  if (item.type === 'chunk') {
    assert(!app && item.isEntry && !item.imports.length, 'Expected one client entry')
    app = item.code
  } else if (item.fileName.endsWith('.css')) {
    assert(!styles, 'Expected one stylesheet')
    styles = Buffer.from(item.source).toString()
  } else add(item.fileName, item.source)
}
assert(app && styles)

// Include only Vite outputs, known illustrations, and installed reader
// dependencies. The working directory may contain private library exports.
for (const image of [
  'sun.svg',
  'valley.webp',
  'night.webp',
  'moonlight.webp',
  'moonlight.svg',
  'moon.webp',
  'atlas.webp',
  'crane.webp',
  'studio.webp',
  'window.webp',
  'cover-0.webp',
  'cover-1.webp',
  'cover-2.webp',
])
  add(image, readFileSync('public/' + image))
for (const dir of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
  const root = 'node_modules/pdfjs-dist/' + dir + '/'
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isFile()) add('pdfjs/' + dir + '/' + entry.name, readFileSync(root + entry.name))
  }
}
for (const file of ['tesseract-core-lstm.js', 'tesseract-core-lstm.wasm'])
  add('ocr/' + file, readFileSync('node_modules/tesseract.js-core/' + file))
add('potion-en-v1.bin', readFileSync('public/potion-en-v1.bin'))
add('ocr/eng.bin', readFileSync('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'))
// Vite removes the original PDF worker's notice when bundling its script.
// Keep that notice alongside the other embedded dependency licenses.
const workerNotice = readFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'utf8').match(
  /^\/\*\*[\s\S]*?@licend[\s\S]*?\*\//,
)?.[0]
assert(workerNotice, 'Missing PDF worker notice')
const notes = [
  readFileSync('THIRD-PARTY.txt', 'utf8'),
  workerNotice,
  'fake-indexeddb · Temporary trial only',
  readFileSync('node_modules/fake-indexeddb/LICENSE', 'utf8'),
]
for (const [name, , data] of assets) {
  if (name.startsWith('pdfjs/') && /\/LICENSE/i.test(name))
    notes.push(name, Buffer.from(data, 'base64').toString())
}
add('licenses.txt', notes.join('\n\n'))

const archive = gzipSync(JSON.stringify({ app, styles, assets }), { level: 6 }).toString('base64')
const boot = readFileSync('scripts/trial-runtime.js', 'utf8').replaceAll('\r\n', '\n')
assert(!/<\/script/i.test(boot))
const hash = createHash('sha256').update(boot).digest('base64')
const html = readFileSync('scripts/trial.html', 'utf8')
  .replace('BOOT_HASH', () => hash)
  .replace(/\s*BOOT_SCRIPT\s*/, () => boot)
  .replace(/\s*EMBEDDED_ASSETS\s*/, () => archive)
// CSP covers the exact contents of the module element, including whitespace.
assert(html.includes('<script type="module">' + boot + '</script>'))
assert(html.includes("'sha256-" + hash + "'"))
assert(html.includes(archive))
mkdirSync(dirname(target), { recursive: true })
writeFileSync(target, html)
console.log(
  target,
  assets.length,
  'embedded files,',
  (Buffer.byteLength(html) / (1024 * 1024)).toFixed(1),
  'MiB',
)
