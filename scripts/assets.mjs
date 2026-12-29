import { cpSync } from 'node:fs'
for (const name of ['cmaps', 'standard_fonts', 'wasm', 'iccs', 'LICENSE'])
  cpSync('node_modules/pdfjs-dist/' + name, 'public/pdfjs/' + name, { recursive: true })

// Only one browser engine and the compact integer English model are needed.
// Use .bin to keep static hosts from treating the model as HTTP gzip encoding.
for (const name of ['tesseract-core-lstm.js', 'tesseract-core-lstm.wasm'])
  cpSync('node_modules/tesseract.js-core/' + name, 'public/ocr/' + name)
cpSync('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'public/ocr/eng.bin')
