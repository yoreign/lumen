import type { Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'

/** Synthetic files built locally, independent of reader implementation and network. */
export function epubFixture() {
  const entries = {
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8(
      '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
    ),
    'OPS/book.opf': strToU8(`<package xmlns="http://www.idpf.org/2007/opf">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Field Notes</dc:title><dc:creator>Lumen Test</dc:creator></metadata>
      <manifest>
        <item id="cover" properties="cover-image" href="images/cover%20image.png" media-type="image/png"/>
        <item id="first" href="chapters/one.xhtml" media-type="application/xhtml+xml"/>
        <item id="last" href="chapters/two.xhtml" media-type="application/xhtml+xml"/>
      </manifest><spine><itemref idref="first"/><itemref idref="last"/></spine></package>`),
    'OPS/chapters/one.xhtml':
      strToU8(`<html><head><title>Chapter one</title><style>body { color: red; }</style></head>
      <body><h1>The clearing</h1><p>Stars are <em>visible after dusk.</em></p>
      <a href="two.xhtml#clouds">Follow the clouds</a>
      <img src="../images/cover%20image.png" alt="Embedded image" />
      <math display="block"><mfrac><mi>a</mi><mi>b</mi></mfrac><annotation-xml>Ignore annotation</annotation-xml></math>
      <svg viewBox="0 0 100 40"><circle cx="50" cy="20" r="15" fill="#888" onclick="alert(1)" />
      <foreignObject><iframe src="https://unwanted.invalid/"></iframe></foreignObject></svg>
      <img src="https://unwanted.invalid/example" onerror="document.title='external code executed'"/>
      <script>document.title='external code executed'</script>
      <iframe src="https://unwanted.invalid/example"></iframe>
      <a href="https://unwanted.invalid/">External reference</a></body></html>`),
    'OPS/chapters/two.xhtml': strToU8(`<html><body><h1>After dark</h1>
      ${'<p>Follow the movement of a single cloud above the horizon.</p>'.repeat(65)}
      <h2 id="clouds">Cumulus clouds</h2><!-- aside --><p>Rain in the distance.</p></body></html>`),
    'OPS/images/cover image.png': Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
      'base64',
    ),
  }
  return { name: 'sample.epub', mimeType: 'application/epub+zip', buffer: Buffer.from(zipSync(entries)) }
}

export function pdfFixture(scan = '0 0 0 rg 20 20 30 30 re f') {
  const stream = (text: string) => '<< /Length ' + text.length + ' >>\nstream\n' + text + '\nendstream'
  const body = (stream: number) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 430 600]
    /Resources << /Font << /F1 3 0 R >> >> /Contents ${stream} 0 R >>`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 3 /Kids [4 0 R 6 0 R 8 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    body(5),
    stream(
      'BT /F1 18 Tf 22 540 Td (First page with selectable text.) Tj 0 -45 Td (Letters become landmarks.) Tj ET',
    ),
    body(7),
    stream('BT /F1 18 Tf 22 540 Td (Another chance to remember.) Tj ET'),
    body(9),
    stream(scan),
    '<< /Title (Recall reader) /Author (Lumen Test) >>',
  ]
  let output = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((obj, index) => {
    offsets.push(output.length)
    output += `${index + 1} 0 obj\n${obj}\nendobj\n`
  })
  const start = output.length
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  output += offsets.map((off) => String(off).padStart(10, '0') + ' 00000 n \n').join('')
  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 10 0 R >>\nstartxref\n${start}\n%%EOF\n`
  return { name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from(output, 'ascii') }
}

/** Page three is a vector diagram with no PDF text layer. */
export function diagramFixture() {
  return pdfFixture(
    [
      '0.98 0.97 0.94 rg 0 0 430 600 re f',
      '0.12 0.15 0.14 RG 3 w 55 108 m 55 500 l 55 108 m 380 108 l S',
      '0.85 0.86 0.82 RG 1 w 55 200 m 380 200 l 55 300 m 380 300 l 55 400 m 380 400 l S',
      '0.18 0.51 0.45 rg 80 110 58 186 re f',
      '0.89 0.40 0.20 rg 156 110 58 306 re f',
      '0.50 0.46 0.72 rg 232 110 58 247 re f',
      '0.86 0.65 0.17 rg 308 110 58 363 re f',
    ].join('\n'),
  )
}

// A real JPEG in a PDF image stream on page 3. No text layer or alternative text.
export async function scannedPdf(page: Page) {
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1290
    canvas.height = 1800
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'black'
    ctx.font = '65px sans-serif'
    ctx.fillText('Sunlight warms the lake.', 120, 260)
    ctx.fillText('Ice reflects light.', 120, 860)
    ctx.fillText('Water stores heat.', 120, 1450)
    return canvas.toDataURL('image/jpeg', 0.97).split(',')[1]
  })
  return pdfFixture(
    'q 430 0 0 600 0 0 cm BI /W 1290 /H 1800 /CS /RGB /BPC 8 /F [/AHx /DCT] ID\n' +
      Buffer.from(encoded, 'base64').toString('hex') +
      '>\nEI Q',
  )
}
