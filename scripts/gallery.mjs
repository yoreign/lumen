// Build a standalone field guide from a fresh run of scripts/screens.mjs.
// node scripts/gallery.mjs [day directory] [output file] [moonlight directory]
// WebP keeps the guide small. On systems without ImageMagick, embed the PNGs.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'

const [, , dir = 'release/screens', output = 'release/Lumen-tour.html', moonlight] = process.argv
const file = (path) => readFileSync(path, 'utf8')
const dataUrl = (mime, buffer) => 'data:' + mime + ';base64,' + buffer.toString('base64')
const fontRoot = (family) => 'node_modules/@fontsource-variable/' + family
function font(family) {
  return dataUrl(
    'font/woff2',
    readFileSync(fontRoot(family) + '/files/' + family + '-latin-wght-normal.woff2'),
  )
}
const text = file('scripts/gallery.html')
const names = [
  'Desk',
  'Margin',
  'Practice',
  'Develop',
  'Claim-mind',
  'Train-links',
  'Pair',
  'Pair-check',
  'Pair-save',
  'Outline',
  'Draft',
  'Synthesis-card',
]
function screenshots(directory) {
  const shots = {}
  for (const entry of names)
    for (const size of ['', '-mobile']) {
      const name = entry + size
      const png = join(directory, name + '.png')
      const converted = spawnSync('convert', [png, '-quality', '90', 'webp:-'], {
        timeout: 10000,
        maxBuffer: 8 * 1024 * 1024,
      })
      shots[name] =
        converted.status === 0 && converted.stdout?.toString('ascii', 8, 12) === 'WEBP'
          ? dataUrl('image/webp', converted.stdout)
          : dataUrl('image/png', readFileSync(png))
    }
  return shots
}
const images = { day: screenshots(dir) }
if (moonlight) images.moonlight = screenshots(moonlight)
const licenses = ['manrope', 'source-serif-4']
  .map((family) => file(fontRoot(family) + '/LICENSE'))
  .join('\n\n')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
const document = text
  .replace('__APPEARANCE__', moonlight ? 'moonlight' : 'day')
  .replace('__SUN__', dataUrl('image/svg+xml', readFileSync('public/sun.svg')))
  .replace('__MOON__', dataUrl('image/svg+xml', readFileSync('public/moonlight.svg')))
  .replace('__MANROPE__', font('manrope'))
  .replace('__SERIF__', font('source-serif-4'))
  .replace('__LICENSES__', () => licenses)
  .replace('__IMAGES__', () => JSON.stringify(images))
if (/__(APPEARANCE|SUN|MOON|MANROPE|SERIF|LICENSES|IMAGES)__/.test(document))
  throw Error('Missing data in gallery template')
mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, document)
console.log(
  output,
  Object.keys(images).length * names.length * 2 +
    ' screens, ' +
    (Buffer.byteLength(document) / 1048576).toFixed(1) +
    ' MiB',
)
