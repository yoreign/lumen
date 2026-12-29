import type { OcrReply, OcrRequest } from './ocr'

// Classic, same-origin web worker. These are the only bindings we use from
// tesseract.js-core. No third-party worker, CDN loader or persistent cache.
declare function importScripts(url: string): void
declare function TesseractCore(options: {
  wasmBinary: Uint8Array
  TesseractProgress: (percent: number) => void
  print: () => void
  printErr: () => void
}): Promise<{
  FS: { writeFile: (name: string, data: Uint8Array) => void }
  TessBaseAPI: new () => {
    Init: (dir: null, lang: string, engine: number) => number
    SetVariable: (name: string, value: string) => boolean
    SetImageFile: () => number
    Recognize: (monitor: null) => number
    GetUTF8Text: () => string
    End: () => void
  }
}>

const send = (reply: OcrReply) => self.postMessage(reply)
async function bytes(url: URL, compressed = false) {
  const response = await fetch(url, { mode: 'same-origin', redirect: 'error' })
  if (!response.ok || !response.body) throw Error()
  const source = compressed
    ? new Response(response.body.pipeThrough(new DecompressionStream('gzip')))
    : response
  return new Uint8Array(await source.arrayBuffer())
}

self.onmessage = async ({ data }: MessageEvent<OcrRequest>) => {
  try {
    const { base, png, dpi, full } = data
    const directory = new URL(base)
    if (directory.origin !== self.location.origin) throw Error()
    importScripts(new URL('tesseract-core-lstm.js', directory).href)
    const [wasmBinary, model] = await Promise.all([
      bytes(new URL('tesseract-core-lstm.wasm', directory)),
      bytes(new URL('eng.bin', directory), true),
    ])
    let last = -1
    const core = await TesseractCore({
      wasmBinary,
      print: () => {},
      printErr: () => {},
      TesseractProgress: (percent) => {
        const level = Math.min(99, Math.floor(percent / 5) * 5)
        if (level > last) {
          last = level
          send({ progress: level })
        }
      },
    })
    core.FS.writeFile('/eng.traineddata', model)
    core.FS.writeFile('/input', new Uint8Array(png))
    const api = new core.TessBaseAPI()
    try {
      if (api.Init(null, 'eng', 1) !== 0) throw Error()
      // Detect columns on a full page. Treat a user crop as one block of text.
      api.SetVariable('tessedit_pageseg_mode', full ? '3' : '6')
      api.SetVariable('user_defined_dpi', String(dpi))
      send({ progress: 0 })
      if (api.SetImageFile() !== 0 || api.Recognize(null) !== 0) throw Error()
      send({ text: api.GetUTF8Text().trim() })
    } finally {
      api.End()
    }
  } catch {
    // Engine errors can contain document text. Keep them out of logs and UI.
    send({ failed: true })
  }
}
