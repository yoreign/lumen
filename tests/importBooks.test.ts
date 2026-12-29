import { sameFile } from '../src/storage/files'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { additions, inspectFiles, isBook, maxFiles, maxSelection } from '../src/library/importBooks'
import { inspectBook } from '../src/reader/import'
import type { Book } from '../src/types'

vi.mock('../src/reader/import', () => ({ inspectBook: vi.fn() }))

const MiB = 1024 * 1024
const source = (id: string, format: Book['format'] = 'pdf'): Book => ({
  id,
  title: 'Shared title',
  author: '',
  format,
  pages: 3,
  page: 1,
  fraction: 0,
  updated: 0,
})
const file = (name: string, content = 'letters') => new File([content], name)
const signal = () => new AbortController().signal

describe('exact book copies', () => {
  test('reads bounded pieces, rejects different sizes without reading, checks the middle and the last byte', async () => {
    const bytes = new Uint8Array(2 * MiB + 50_000)
    const left = new Blob([bytes])
    const chunks = vi.spyOn(left, 'slice')
    const whole = vi.spyOn(left, 'arrayBuffer')
    expect(await sameFile(left, new Blob(), signal())).toBe(false)
    expect(chunks).not.toHaveBeenCalled()
    expect(await sameFile(left, new Blob([bytes]), signal())).toBe(true)
    const sizes = chunks.mock.calls.map(([start, end]) => end! - start!)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(MiB)
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(left.size)
    expect(whole).not.toHaveBeenCalled()
    for (const at of [
      0,
      16383,
      16384,
      MiB + 16383,
      MiB + 16384,
      bytes.length - 16385,
      bytes.length - 16384,
      bytes.length - 1,
    ]) {
      bytes[at] = 1
      expect(await sameFile(left, new Blob([bytes]), signal())).toBe(false)
      bytes[at] = 0
    }
  })
  test('small files and adjacent slice boundaries compare every byte', async () => {
    for (const length of [0, 1, 16384, 16385, 32768, 32769]) {
      const a = new Blob([new Uint8Array(length)])
      expect(await sameFile(a, a, signal())).toBe(true)
      if (length) {
        const b = new Uint8Array(length)
        b[length - 1] = 1
        expect(await sameFile(a, new Blob([b]), signal())).toBe(false)
      }
    }
  })
  test('aborting between slices stops further reads', async () => {
    const controller = new AbortController()
    const file = new Blob([new Uint8Array(2 * MiB)])
    const read = vi.spyOn(file, 'slice')
    const pending = sameFile(file, new Blob([file]), controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(read).toHaveBeenCalledTimes(1)
  })
})

describe('sequential inspection', () => {
  beforeEach(() => {
    vi.mocked(inspectBook)
      .mockReset()
      .mockImplementation(async (file) => source(file.name))
  })
  test('groups renamed copies, checks each saved book once and stops after all matches', async () => {
    const original = Object.freeze(source('original'))
    const other = source('other')
    const getBlob = vi.fn(async (id: string) =>
      id === original.id ? file('saved.pdf') : file('second.pdf', 'another'),
    )
    const incoming = [file('1.pdf'), file('2.pdf', 'another'), file('3.pdf')]
    const { rows, unchecked } = await inspectFiles(
      incoming,
      [source('ignored', 'epub'), original, other, source('later')],
      getBlob,
      signal(),
      vi.fn(),
    )
    expect(unchecked).toBe(0)
    expect(getBlob.mock.calls.flat()).toEqual(['original', 'other'])
    const books = rows.filter(isBook)
    expect(books.map((row) => row.existing?.id)).toEqual(['original', 'other', 'original'])
    expect(books[2].copyOf).toBe(0)
    const add = additions([books[1], books[2]], 'Rain')
    expect(add.books.map((b) => [b.id, b.shelves])).toEqual([
      ['2.pdf', ['Rain']],
      ['3.pdf', ['Rain']],
    ])
    expect(Object.keys(add.files)).toEqual(['2.pdf', '3.pdf'])
    expect(add.files['2.pdf']).toBe(incoming[1])
    expect(original).toEqual(source('original'))
  })
  test('avoids reloading unrelated file sizes and rechecks a restored book with the same ID', async () => {
    const book = source('one')
    const read = vi.fn(async () => file('one.pdf', 'long content'))
    const check = (book: Book, content: string) =>
      inspectFiles([file('two.pdf', content)], [book], read, signal(), vi.fn())
    await check(book, 'short')
    await check(book, 'other')
    expect(read).toHaveBeenCalledTimes(1)
    const { rows } = await check(book, 'long content')
    expect(read).toHaveBeenCalledTimes(2)
    expect(rows[0]).toMatchObject({ existing: book })
    await check({ ...book }, 'other')
    expect(read).toHaveBeenCalledTimes(3)
  })
  test('reports unreadable files and failed library comparisons without losing the remaining selection', async () => {
    vi.mocked(inspectBook).mockRejectedValueOnce(new Error('Corrupt book'))
    const { rows, unchecked } = await inspectFiles(
      [file('broken.pdf'), file('ok.pdf')],
      [source('absent')],
      async () => {
        throw Error('Missing')
      },
      signal(),
      vi.fn(),
    )
    expect(rows[0]).toMatchObject({ error: 'Corrupt book' })
    expect(rows[1]).toMatchObject({ book: { id: 'ok.pdf' } })
    expect(unchecked).toBe(1)
  })
  test('cancels after an in-flight parse with no second parse or library read', async () => {
    const controller = new AbortController()
    vi.mocked(inspectBook).mockImplementationOnce(async () => {
      await Promise.resolve()
      controller.abort()
      return source('first')
    })
    const read = vi.fn()
    await expect(
      inspectFiles([file('a.pdf'), file('b.pdf')], [source('old')], read, controller.signal, vi.fn()),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(inspectBook).toHaveBeenCalledTimes(1)
    expect(read).not.toHaveBeenCalled()
  })
  test('checks the file count before parsing and accounts for storage modes requiring buffers', async () => {
    await expect(
      inspectFiles(Array(maxFiles + 1).fill(file('a.pdf')), [], vi.fn(), signal(), vi.fn()),
    ).rejects.toThrow('100 files')
    expect(inspectBook).not.toHaveBeenCalled()
    expect(maxSelection(false)).toBe(256 * MiB)
    expect(maxSelection(true)).toBe(1024 * MiB)
  })
})
