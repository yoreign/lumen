import { cpSync } from 'node:fs'
for (const name of ['cmaps', 'standard_fonts', 'wasm', 'iccs', 'LICENSE'])
  cpSync('node_modules/pdfjs-dist/' + name, 'public/pdfjs/' + name, { recursive: true })
