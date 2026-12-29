import { assetUrl } from '../edition'

// PDF.js can ask the main thread for a font, CMap or decoder by name.
// File editions resolve these requests in the embedded asset table.
const folders = {
  cMapUrl: 'cmaps',
  standardFontDataUrl: 'standard_fonts',
  wasmUrl: 'wasm',
}

export class EmbeddedPdfAssets {
  async fetch({ kind, filename }: { kind: keyof typeof folders; filename: string }) {
    const url = assetUrl('/pdfjs/' + folders[kind] + '/' + filename)
    const response = await fetch(url)
    if (!response.ok) throw Error('Missing embedded PDF resource')
    return new Uint8Array(await response.arrayBuffer())
  }
}
