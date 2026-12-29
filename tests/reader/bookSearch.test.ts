import { expect, test } from 'vitest'
import { bookSearch, resultSize } from '../../src/reader/bookSearch'

test('a very frequent term keeps bounded snippets and retains raw offsets across large pages', async () => {
  const text = '🌊x\n'.repeat(49_999)
  const second = 'Before x after'
  const index = bookSearch(
    { pages: 2, text: async (page) => (page === 1 ? text : second) },
    'guide',
    'x',
  )
  const { signal } = new AbortController()
  await index.scan(signal, () => {})
  const snapshot = index.snapshot()
  expect(snapshot.complete).toBe(true)
  expect(snapshot.total).toBe(50_000)
  expect(snapshot.initial).toHaveLength(resultSize)
  const last = await index.batch(49_992, signal)
  expect(last).toHaveLength(8)
  expect(last.at(-2)?.source).toEqual({
    bookId: 'guide',
    page: 1,
    quote: 'x',
    start: text.length - 2,
    end: text.length - 1,
  })
  expect(last.at(-1)?.source).toEqual({ bookId: 'guide', page: 2, quote: 'x', start: 7, end: 8 })
  expect((await index.batch(4096, signal))[0].source.start).toBe(4096 * 4 + 2)
})

test('a paused scan resumes without duplicating hits and reports unreadable pages', async () => {
  const order: number[] = []
  const index = bookSearch(
    {
      pages: 4,
      text: async (page) => {
        order.push(page)
        if (page === 3) throw Error('Missing page')
        return 'Take a closer look.'
      },
    },
    'guide',
    'closer',
  )
  const pause = new AbortController()
  await index.scan(pause.signal, () => pause.abort())
  expect(index.snapshot()).toMatchObject({ total: 1, complete: false })
  await index.scan(new AbortController().signal, () => {})
  expect(order).toEqual([1, 2, 3, 4])
  expect(index.snapshot()).toMatchObject({ total: 3, complete: true, unreadable: true })
  expect(index.snapshot().initial.map(({ source }) => source.page)).toEqual([1, 2, 4])
})
