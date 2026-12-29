import { expect, test, vi } from 'vitest'
import { emptyTrail, remember, retrace, type Place } from '../../src/reader/jumps'
import { internalDestination } from '../../src/reader/pdfLinks'

const place = (page: number, fraction = 0): Place => ({ page, fraction, across: 0 })

test('book jumps keep 32 places, discard the forward branch on a new jump and ignore repeats', () => {
  let trail = emptyTrail
  for (let n = 1; n <= 75; n++) trail = remember(trail, place(n), place(n + 1))
  expect(trail.back).toHaveLength(32)
  expect(trail.back[0].page).toBe(44)
  const leaving = { ...place(76, 0.12), across: 0.73 }
  const { dest, next } = retrace(trail, 'back', leaving)!
  expect(dest).toEqual(place(75))
  expect(next.forward).toEqual([leaving])
  expect(retrace(next, 'forward', dest)?.dest).toEqual(leaving)
  expect(remember(next, dest, { ...dest })).toBe(next)
  const different = remember(next, dest, place(75, 0.7))
  expect(different.forward).toEqual([])
  expect(different.back.at(-1)).toEqual(dest)
  expect(emptyTrail).toEqual({ back: [], forward: [] })
})

test('two matches fitting on a single page are different places', () => {
  const first = { ...place(1), focus: { bookId: 'lake', page: 1, quote: 'ice', start: 1, end: 4 } }
  const second = { ...place(1), focus: { ...first.focus, start: 5, end: 8 } }
  expect(retrace(remember(emptyTrail, first, second), 'back', second)?.dest).toEqual(first)
})

test('GoTo supports named and explicit local pages, and keeps the user zoom', async () => {
  const pdf = {
    numPages: 4,
    getPageIndex: vi.fn(async () => 2),
    getDestination: vi.fn(async () => [{ num: 12, gen: 0 }, { name: 'XYZ' }, 36, 188, 40]),
  }
  const go = (dest: unknown) => internalDestination(pdf, dest)
  expect(await go('answer')).toEqual({ page: 3, point: { left: 36, top: 188 } })
  expect(pdf.getPageIndex).toHaveBeenCalledWith({ num: 12, gen: 0 })
  expect(await go([0, { name: 'Fit' }])).toMatchObject({ page: 1 })
  expect(await go([1, { name: 'FitH' }, 25])).toEqual({ page: 2, point: { top: 25 } })
  expect(await go([1, { name: 'FitBV' }, 30])).toEqual({ page: 2, point: { left: 30 } })
  expect(await go([2, { name: 'FitR' }, 10, 29, 85, 101])).toEqual({
    page: 3,
    point: { left: 10, top: 101 },
  })
})

test('broken or oversized destinations are ignored before querying the PDF worker', async () => {
  const pdf = {
    numPages: 3,
    getPageIndex: vi.fn(async () => 1),
    getDestination: vi.fn(async () => null),
  }
  for (const dest of [
    null,
    '',
    'a'.repeat(513),
    { url: 'https://unwanted.invalid/' },
    [0, { name: 'Launch' }],
    [-1, { name: 'Fit' }],
    [3, { name: 'Fit' }],
    [1.2, { name: 'Fit' }],
    [null, { name: 'Fit' }],
    [{ num: -1, gen: 0 }, { name: 'Fit' }],
    [{ num: 1, gen: -5 }, { name: 'Fit' }],
    [0, { name: 'FitR' }, 1, 2, null, 4],
    [0, { name: 'XYZ' }, 0, NaN, null],
    [0, { name: 'XYZ' }, 0, 0],
    [0, { name: 'FitH' }, Infinity],
    [0, { name: 'FitV' }, 'x'],
    new Array(10_000),
  ])
    expect(await internalDestination(pdf, dest)).toBeUndefined()
  expect(pdf.getDestination).not.toHaveBeenCalled()
  expect(pdf.getPageIndex).not.toHaveBeenCalled()
})
