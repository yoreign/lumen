import { strToU8, zipSync } from 'fflate'

export const dailyTitle = 'Winter field notes'
export const entries = ['Getting started', 'Cycles', 'A worked model', 'Notes and references', 'Summary']

// Five headings across two spine documents. The first document alone contains
// more than 100 occurrences of the same term and a multi-screen paragraph.
export function longEpub(ncx = false) {
  const targets = [
    'first.xhtml#intro',
    'first.xhtml#cycles',
    'first.xhtml#model',
    'first.xhtml#notes',
    'last.xhtml#summary',
  ]
  const links = entries
    .map((entry, i) =>
      ncx
        ? '<navPoint><navLabel><text>' +
          entry +
          '</text></navLabel><content src="' +
          targets[i] +
          '"/></navPoint>'
        : '<li><a href="' + targets[i] + '">' + entry + '</a></li>',
    )
    .join('')
  const toc = ncx
    ? '<ncx><navMap>' + links + '</navMap></ncx>'
    : '<html xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>' +
      links +
      '</ol></nav></body></html>'
  const manifest = ncx
    ? '<item id="toc" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'
    : '<item id="toc" href="toc.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
  const rows = (first: number, count: number) =>
    Array.from(
      { length: count },
      (_, i) =>
        '<p>Station ' +
        (first + i) +
        '. A patch of open water may absorb more sunlight than adjacent ice. Consider late-season melt.</p>',
    ).join('')
  const long = Array.from(
    { length: 50 },
    (_, i) =>
      'Observation ' +
      (i + 1) +
      ' describes how <em>incoming sunlight</em> changed during a cold morning.',
  ).join(' ')
  const files = {
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8(
      '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>',
    ),
    'book.opf': strToU8(
      '<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' +
        dailyTitle +
        '</dc:title><dc:creator>Lumen Test</dc:creator></metadata><manifest><item id="start" href="first.xhtml" media-type="application/xhtml+xml"/><item id="end" href="last.xhtml" media-type="application/xhtml+xml"/>' +
        manifest +
        '</manifest><spine><itemref idref="start"/><itemref idref="end"/></spine></package>',
    ),
    [ncx ? 'toc.ncx' : 'toc.xhtml']: strToU8(toc),
    'first.xhtml': strToU8(
      '<html><body><h1 id="intro">Getting started</h1>' +
        rows(1, 30) +
        '<h2 id="cycles">Cycles</h2><p id="deep">' +
        long +
        '</p>' +
        rows(31, 110) +
        '<h2 id="model">A worked model</h2><p>Here are the <a href="#notes">assumptions</a> behind the model.</p>' +
        rows(141, 15) +
        '<h2 id="notes">Notes and references</h2><p>Check the date, weather and context of the observation.</p></body></html>',
    ),
    'last.xhtml': strToU8('<html><body><h1 id="summary">Summary</h1>' + rows(156, 5) + '</body></html>'),
  }
  return {
    name: 'field-notes.epub',
    mimeType: 'application/epub+zip',
    buffer: Buffer.from(zipSync(files)),
  }
}
