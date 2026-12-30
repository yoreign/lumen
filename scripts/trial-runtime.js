// Runs inside the downloaded HTML. Use only the embedded file table.
// Every blob URL expires with the document, including worker code.
function bytes(encoded) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded)
  const input = atob(encoded)
  const data = new Uint8Array(input.length)
  for (let i = 0; i < input.length; i++) data[i] = input.charCodeAt(i)
  return data
}

async function startTrial() {
  const embedded = document.getElementById('lumen-assets')
  const body = new Blob([bytes(embedded.textContent)])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
  embedded.remove()
  const { app, styles, assets } = await new Response(body).json()
  const files = Object.create(null)
  const create = (parts, type) => URL.createObjectURL(new Blob(parts, { type }))
  function file(name) {
    const url = files[name]
    if (!url) throw Error('Missing trial file ' + name)
    return url
  }
  globalThis.lumenTrialFile = file
  const scripts = []
  const ocr = {},
    sqlite = {}
  for (const [name, type, base64] of assets) {
    if (name.startsWith('ocr/')) {
      ocr[name] = [type, base64]
      continue
    }
    if (name.startsWith('assets/sqlite3-')) {
      sqlite[name] = [type, base64]
      continue
    }
    const content = bytes(base64)
    if (name.startsWith('assets/') && type === 'text/javascript') scripts.push([name, content])
    else files[name] = create([content], type)
  }
  // A local file and its workers may have distinct opaque origins. Give
  // each worker its own asset bytes. Some engines also reject importScripts
  // on opaque blob URLs, so package the OCR engine in its worker.
  const engine = bytes(ocr['ocr/tesseract-core-lstm.js'][1])
  delete ocr['ocr/tesseract-core-lstm.js']
  for (const [name, content] of scripts) {
    const data = name.startsWith('assets/ocr.worker-')
      ? ocr
      : name.startsWith('assets/worker-')
        ? sqlite
        : undefined
    const setup = data ? `;(${install.toString()})(${JSON.stringify(data)});\n` : ''
    files[name] = create([setup, data === ocr ? engine : '', '\n;', content], 'text/javascript')
  }
  // Only the workers bundled as standalone scripts by the trial build
  // need classic loading. Leave other URLs and browser defaults alone.
  const embeddedWorkers = new Set(scripts.map(([name]) => files[name]))
  globalThis.Worker = class extends Worker {
    constructor(url, options) {
      super(url, embeddedWorkers.has(String(url)) ? { ...options, type: 'classic' } : options)
    }
  }
  document.querySelector('link[rel=icon]').href = file('moonlight.svg')
  const css = document.createElement('style')
  css.textContent = styles.replace(
    /url\((["']?)\/([^)"']+)\1\)/g,
    (_, q, path) => 'url("' + file(path) + '")',
  )
  document.head.append(css)
  await import(create([app], 'text/javascript'))
}

function install(assets) {
  globalThis.lumenTrialFile = (path) => {
    const [type, content] = assets[path]
    return 'data:' + type + ';base64,' + content
  }
}

try {
  await startTrial()
} catch (error) {
  const status = document.getElementById('boot-status')
  if (status) {
    status.textContent =
      'This trial could not open. Check the download and try a newer browser, or use the portable edition.'
    status.setAttribute('role', 'alert')
  }
  console.error(error)
}
