import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
const get = (file) => JSON.parse(readFileSync(file, 'utf8'))
const entries = get('package-lock.json').packages
const notices = [
  'Lumen • third-party software, models and fonts\n\nThe following notices cover the included model and installed production dependencies. Some packages include additional notices in public/pdfjs or dist/pdfjs.',
  readFileSync('scripts/potion-notice.txt','utf8').trim(),
]
for (const [folder, entry] of Object.entries(entries)) {
  if (!folder || entry.dev || entry.optional || !existsSync(folder + '/package.json')) continue
  const pkg = get(folder + '/package.json')
  const license = readdirSync(folder)
    .filter((f) => /^(licen[cs]e|notice|copyright|ofl)(-|\.|$)/i.test(f))
    .sort()
  const texts = license.map((f) => readFileSync(folder + '/' + f, 'utf8').trim())
  if (pkg.name === '@tesseract.js-data/eng')
    texts.push(readFileSync('scripts/ocr-notices.txt', 'utf8').trim())
  notices.push(
    [
      pkg.name + ' ' + pkg.version + ' · ' + pkg.license,
      pkg.homepage || 'https://www.npmjs.com/package/' + pkg.name,
      ...texts,
    ].join('\n\n'),
  )
}
writeFileSync(
  'THIRD-PARTY.txt',
  notices.join('\n\n============================================================\n\n') + '\n',
)
