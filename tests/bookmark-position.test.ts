import { expect, test } from 'vitest'
import { bookmarkAt } from '../src/reader/Bookmarks'

const mark = (fraction: number, page = 2) => ({ page, fraction, label: 'Saved position' })

test('a PDF bookmark survives an offset truncated after the side panel narrows the page', () => {
  const saved = mark(292 / 532)
  const travel = 406
  const applied = Math.floor(saved.fraction * travel) / travel
  expect(Math.abs(saved.fraction - applied)).toBeGreaterThan(0.002)
  expect(bookmarkAt([saved], 2, applied, travel)).toBe(saved)
  expect(bookmarkAt([saved], 2, applied - 1 / travel, travel)).toBeUndefined()
  expect(bookmarkAt([saved], 1, applied, travel)).toBeUndefined()
})

test('short ranges identify the nearest same-page mark independently of list order', () => {
  const earlier = mark(0.492)
  const later = mark(0.503)
  const elsewhere = mark(0.5, 3)
  for (const marks of [
    [earlier, later],
    [later, earlier],
  ]) {
    expect(bookmarkAt([elsewhere, ...marks], 2, 0.5, 100)).toBe(later)
    expect(bookmarkAt(marks, 2, earlier.fraction, 100)).toBe(earlier)
  }
  // A tie has no safe deletion target.
  expect(bookmarkAt([mark(0.495), mark(0.505)], 2, 0.5, 100)).toBeUndefined()
})

test('a whole pixel stays distinct and long chapters retain their original tolerance', () => {
  expect(bookmarkAt([mark(0.21)], 2, 0.2, 100)).toBeUndefined()
  expect(bookmarkAt([mark(1)], 2, 0, 1)).toBeUndefined()
  const nearby = mark(0.0019)
  expect(bookmarkAt([nearby], 2, 0, 5000)).toBe(nearby)
  expect(bookmarkAt([mark(0.002)], 2, 0, 5000)).toBeUndefined()
  expect(bookmarkAt([mark(0.3)], 2, 0)).toBeUndefined()
})

test('a page that fits can identify a sole bookmark or a specific logical target', () => {
  const a = mark(0.25)
  const b = mark(0.75)
  expect(bookmarkAt([a, mark(0, 3)], 2, 0, 0)).toBe(a)
  expect(bookmarkAt([a, b], 2, 0.75, 0)).toBe(b)
  expect(bookmarkAt([a, b], 2, 0, 0)).toBeUndefined()
})
