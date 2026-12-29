import { describe, expect, it } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import {
  bookStudy,
  cleanShelf,
  defaults,
  deskBooks,
  filteredBooks,
  listShelves,
  progress,
  readingStatus,
  saveShelf,
  shelfKey,
  shelfNames,
} from '../src/library/shelves'
import { seed } from '../src/seed'
import type { Book } from '../src/types'

describe('personal reading shelves', () => {
  const { data, files } = seed()
  const [a, b, c] = data.books
  const d: Book = { ...a, id: 'four', updated: a.updated + 100, page: 1, fraction: 0 }
  const all = [a, b, c, d]
  it('groups canonically equivalent names and trims whole code points', () => {
    expect(shelfKey('  LE\u0301on   book\t 2 ')).toBe('léon book 2')
    expect(shelfNames(['  Oceans ', 'OCEANS', '', '  ', '土壌'])).toEqual(['Oceans', '土壌'])
    expect(cleanShelf('⛵'.repeat(90))).toHaveLength(60)
    expect(cleanShelf('😀'.repeat(70))).toBe('😀'.repeat(60))
  })
  it('renames, changes membership and removes one shelf without touching the rest', () => {
    const first = saveShelf(all, '', 'Tides', new Set([a.id, c.id]))
    const second = saveShelf(first, '', 'Earth', new Set([a.id, b.id]))
    const named = saveShelf(second, 'TIDES', 'Moon', new Set([c.id, d.id]))
    expect(listShelves(named)).toEqual({
      names: [
        { key: 'earth', name: 'Earth', count: 2 },
        { key: 'moon', name: 'Moon', count: 2 },
      ],
      unfiled: 0,
    })
    expect(named[0]).toEqual({ ...a, shelves: ['Earth'] })
    expect(named[1]).toBe(second[1])
    expect(saveShelf(named, 'Moon', '', new Set())).toEqual([named[0], named[1], c, d])
    expect(listShelves(all).unfiled).toBe(4)
  })
  it('keeps active and pinned books ahead of a new import and hides only explicitly finished titles', () => {
    expect(deskBooks(all)).toEqual([a, b, c])
    expect(deskBooks([a, b, c, { ...d, opened: a.updated + 200 }]).map((x) => x.id)).toEqual([
      d.id,
      a.id,
      b.id,
    ])
    const pin = { ...c, pinned: true }
    expect(deskBooks([{ ...a, finished: true }, b, pin, d])).toEqual([pin, b, d])
    expect(readingStatus(d)).toBe('Unopened')
    expect(readingStatus({ ...d, opened: 0 })).toBe('Reading')
    expect(progress({ ...d, finished: true })).toBe(0)
  })
  it('combines title/author, format, shelf, reading status and sort order', () => {
    const books = saveShelf(
      [a, { ...b, finished: true }, c, d],
      '',
      'Basics',
      new Set([a.id, b.id, d.id]),
    )
    const filtered = filteredBooks(books, {
      ...defaults,
      query: 'editions',
      shelf: 'basics',
      status: 'Reading',
    })
    expect(filtered.map((x) => x.id)).toEqual([a.id])
    expect(filteredBooks(books, { ...defaults, shelf: null })).toEqual([c])
    expect(filteredBooks(books, { ...defaults, format: 'PDF' })).toHaveLength(0)
    expect(filteredBooks(books, { ...defaults, sort: 'Position' }).map((x) => x.id)).toEqual([
      a.id,
      c.id,
      b.id,
      d.id,
    ])
    expect(
      filteredBooks(
        [
          { ...a, title: 'Book 11' },
          { ...b, title: 'Book 2' },
        ],
        { ...defaults, sort: 'Title' },
      )[0].id,
    ).toBe(b.id)
  })
  it('counts each card only once even when a note and a direct quote span different books', () => {
    const overlap = { ...data.cards[0], source: data.notes[6].source }
    const indirect = { ...data.cards[1], source: undefined }
    const unrelated = { ...data.cards[11], source: undefined }
    const study = { notes: data.notes, cards: [overlap, indirect, unrelated] }
    expect(bookStudy([b], study)).toEqual({ notes: 5, cards: [overlap] })
    expect(bookStudy([a, b], study)).toEqual({ notes: 10, cards: [overlap, indirect] })
  })
  it('round-trips group membership, status, reading timestamps and original book bytes', async () => {
    const books = [
      { ...a, shelves: ['Project', '🌱'.repeat(60)], pinned: true, opened: 52 },
      { ...b, finished: true },
      c,
    ]
    const copy = await parseBackup(await exportBackup({ ...data, books }, async (id) => files[id]))
    expect(copy.data.books).toEqual(books)
    expect(await copy.files[a.id].arrayBuffer()).toEqual(await files[a.id].arrayBuffer())
  })
})
