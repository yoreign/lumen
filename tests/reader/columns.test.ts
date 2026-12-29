import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import { expect, test } from 'vitest'
import { bookSearch } from '../../src/reader/bookSearch'
import { pageMatches } from '../../src/reader/pageText'
import { pdfColumns } from '../../src/reader/pdfColumns'

function run(str: string, left: number, width: number, baseline = 550): TextItem {
  return {
    str,
    width,
    height: 12,
    transform: [12, 0, 0, 12, left, baseline],
    dir: 'ltr',
    fontName: 'F1',
    hasEOL: false,
  }
}

test('wide spaces and reverse column jumps survive chunk boundaries with exact source offsets', () => {
  const items = [
    run('Alpha left', 20, 50),
    run(' ', 70, 160),
    run('Beta right', 230, 52),
    { ...run('', 282, 0), hasEOL: true },
    run('Gamma left', 20, 62, 531),
    run(' ', 82, 148, 531),
    run('Delta right', 230, 56, 531),
  ]
  const text = items.map((i) => i.str).join('')
  const page = pdfColumns()
  page.append(items)
  const layer = pdfColumns()
  items.forEach((item) => layer.append([item]))
  expect(layer.breaks).toEqual(page.breaks)
  expect(page.breaks).toEqual([11, 21, 32])
  const hits = (query: string) => [...pageMatches({ text, breaks: page.breaks }, query)]
  for (const query of ['left Beta', 'right Gamma', 'rightGamma', 'left Delta'])
    expect(hits(query)).toEqual([])
  expect(hits('right')).toMatchObject([
    { start: 16, end: 21 },
    { start: 38, end: 43 },
  ])
})

test('ordinary word spacing, inline runs and wrapping compare against the whole preceding line', () => {
  const columns = pdfColumns()
  const items = [
    run('A long line ends in ', 20, 160),
    run('photo', 185, 27),
    run('synthesis', 20, 49, 531),
    run(' today.', 74, 30, 531),
  ]
  columns.append(items)
  expect(columns.breaks).toEqual([])
  const text = items.map((i) => i.str).join('')
  const [hit] = [...pageMatches({ text, breaks: columns.breaks }, 'photosynthesis')]
  expect(text.slice(hit.start, hit.end)).toBe('photosynthesis')
})

test('rotated and invalid geometry cannot impose guessed column boundaries', () => {
  const columns = pdfColumns()
  columns.append([
    run('left', 10, 25),
    { ...run('rotated', 230, 36), transform: [0, 12, -12, 0, 230, 500] },
    run('right', 240, 28),
    run('bad', 10, NaN),
    run('left', 15, 20),
  ])
  expect(columns.breaks).toEqual([])
})

test('paged matches resume inside a later column after Unicode expansion with bounded excerpts', async () => {
  const left = '🌊ﬁ '.repeat(4094)
  const middle = 'ﬁ ﬁ ﬁ ﬁ'
  const page = {
    text: left + middle + 'another column',
    breaks: [left.length, left.length + middle.length],
  }
  const index = bookSearch({ pages: 1, text: async () => page }, 'guide', 'fi')
  const { signal } = new AbortController()
  await index.scan(signal, () => {})
  expect(index.snapshot().total).toBe(4098)
  const last = await index.batch(4096, signal)
  expect(last).toHaveLength(2)
  expect(last[0]).toEqual({
    before: 'ﬁ ﬁ ',
    after: ' ﬁ',
    source: { bookId: 'guide', page: 1, quote: 'ﬁ', start: left.length + 4, end: left.length + 5 },
  })
  expect(last[1].after).toBe('')
})
