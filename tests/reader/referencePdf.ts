/** Three local pages: two working destinations, a scan and intentionally inert actions. */
export function referencePdf() {
  const stream = (text: string) => '<< /Length ' + text.length + ' >>\nstream\n' + text + '\nendstream'
  const body = (id: number, links: number[]) =>
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 430 600] /Resources << /Font << /F1 3 0 R >> >> /Contents ' +
    id +
    ' 0 R /Annots [' +
    links.map((i) => i + ' 0 R').join(' ') +
    '] >>'
  const link = (y: number, target: string, right = 244) =>
    '<< /Type /Annot /Subtype /Link /Rect [20 ' +
    (y - 4) +
    ' ' +
    right +
    ' ' +
    (y + 16) +
    '] /Border [0 0 0] ' +
    target +
    ' >>'
  const lines = (items: [number, string][]) =>
    stream(items.map(([top, text]) => 'BT /F1 16 Tf 22 ' + top + ' Td (' + text + ') Tj ET').join('\n'))
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /Names << /Dests << /Names [(answer) [6 0 R /XYZ 22 99 null]] >> >> >>',
    '<< /Type /Pages /Count 3 /Kids [4 0 R 6 0 R 8 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    body(5, [10, 11, 12, 13, 14, 15, 16, 17]),
    lines([
      [550, 'See the worked example'],
      [510, 'Light and heat in a lake'],
      [470, 'Open the diagram'],
      [400, 'External website'],
      [357, 'Remote file'],
      [310, 'Script'],
      [250, 'Missing destination'],
      [190, 'Hidden annotation'],
      [120, 'Broken destination'],
    ]),
    body(7, [18]),
    lines([
      [550, 'A worked example'],
      [370, 'A change in snow cover'],
      [87, 'Open water absorbs more light.'],
      [46, 'Back to the introduction'],
    ]),
    body(9, [19]),
    stream('0.1 0.2 0.3 rg 22 545 188 21 re f'),
    link(550, '/A << /S /GoTo /D (answer) >>', 200),
    link(470, '/Dest [8 0 R /Fit]', 152),
    link(400, '/A << /S /URI /URI (https://unwanted.invalid/) >>'),
    link(357, '/A << /S /GoToR /F (https://unwanted.invalid/book.pdf) /D [0 /Fit] >>'),
    link(310, '/A << /S /JavaScript /JS (document.title = \\(bad\\)) >>'),
    link(250, '/Dest (missing)'),
    link(190, '/F 2 /Dest [8 0 R /Fit]'),
    link(120, '/Dest [999 /Fit]'),
    link(46, '/Dest [4 0 R /FitH 600]', 198),
    link(550, '/Dest [4 0 R /Fit]', 210),
    '<< /Title (Lake references) /Author (Lumen Test) >>',
  ]
  let output = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((obj, index) => {
    offsets.push(output.length)
    output += index + 1 + ' 0 obj\n' + obj + '\nendobj\n'
  })
  const start = output.length
  output += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n'
  output += offsets.map((off) => String(off).padStart(10, '0') + ' 00000 n \n').join('')
  output +=
    'trailer\n<< /Size ' +
    (objects.length + 1) +
    ' /Root 1 0 R /Info 20 0 R >>\nstartxref\n' +
    start +
    '\n%%EOF\n'
  return { name: 'lake.pdf', mimeType: 'application/pdf', buffer: Buffer.from(output, 'ascii') }
}
