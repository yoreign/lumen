import { readFileSync } from 'node:fs'
import { beforeAll, describe, it, expect } from 'vitest'
import init, { type Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { zipSync, unzipSync } from 'fflate'
import { extractDatabase } from '../src/recall/anki/archive'
import { readDatabase } from '../src/recall/anki/database'
import { convert, recognize } from '../src/recall/anki/convert'
import { previewImport } from '../src/recall/plainText'
import { createCard } from '../src/recall/scheduler'

let sqlite: Sqlite3Static
beforeAll(async () => {
  sqlite = await init()
})
const decks = ['mixed-modern', 'mixed-legacy-scheduled'] as const

function bytes(name: string) {
  return new Uint8Array(readFileSync('tests/fixtures/anki/' + name + '.apkg'))
}

function load(name: string) {
  const file = bytes(name)
  const db = extractDatabase(file)
  const before = db.slice(0, 100)
  const result = readDatabase(sqlite, db)
  expect(db.slice(0, 100)).toEqual(before)
  return result
}

const basic = [
  ['What describes the steepness of a straight line?', 'Its slope.'],
  ['Which sample is warmer, 7 °C or 3 °C?', '7 °C.\nIt is 4 °C warmer.'],
  ['What does 3 < 5 mean?', 'Three is smaller than five.\n3 & 5 are odd.'],
]
const mixed = [
  ...basic,
  ['Opposite sides of a parallelogram', 'Parallel pairs'],
  ['Parallel pairs', 'Opposite sides of a parallelogram'],
  ['The earliest light of day', 'Dawn'],
  ['Dawn', 'The earliest light of day'],
  ['Name the point directly overhead.', 'The zenith.'],
  ['How many hours make a day?', '24'],
  [
    'A triangle has […] sides and three corners.',
    'A triangle has three sides and three corners.\n\nCount each edge once.',
  ],
  [
    'A triangle has three sides and [count] corners.',
    'A triangle has three sides and three corners.\n\nCount each edge once.',
  ],
  ['Unlike […], […] points towards the Antarctic.', 'Unlike north, south points towards the Antarctic.'],
]

describe('original Anki package exports', () => {
  it.each(decks)('reads the card rows, stock layouts and nested deck in %s', (name) => {
    const result = load(name)
    expect(result.summary).toEqual({ total: 14, skipped: { media: 2 } })
    expect(result.cards).toEqual(
      mixed.map(([front, back]) => ({ front, back, deck: 'Lab journal::Patterns – Δ' })),
    )
  })
  it('reads a metadata-free .anki2 deck exported by genanki', () => {
    const result = load('basic-legacy1')
    expect(result.summary).toEqual({ total: 3, skipped: {} })
    expect(result.cards).toEqual(basic.map(([front, back]) => ({ front, back, deck: 'Field notes' })))
  })
  it('skips duplicate cards across Anki versions without touching old schedules', () => {
    const existing = load(decks[0]).cards.map((card) => createCard({ ...card, due: 456, flagged: true }))
    expect(previewImport(load(decks[1]), existing, '')).toEqual({ duplicates: 12, additions: [] })
    expect(existing.every((card) => card.due === 456 && card.flagged)).toBe(true)
  })
})

describe('bounded package extraction', () => {
  it('rejects oversized collection declarations before inflating ZIP entries', () => {
    const archive = zipSync({ 'collection.anki2': new Uint8Array(1024) })
    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength)
    const directory = view.getUint32(archive.length - 6, true)
    view.setUint32(directory + 24, 24 * 1024 * 1024 + 1, true)
    expect(() => extractDatabase(archive)).toThrow(/24 MiB/)
  })

  it('limits total rows and the text sent back to the main thread', () => {
    const db = new sqlite.oo1.DB(':memory:')
    try {
      db.exec(
        'CREATE TABLE col(ver,models,decks); CREATE TABLE cards(nid,did,ord); CREATE TABLE notes(id INTEGER PRIMARY KEY,mid,flds)',
      )
      const model = {
        id: 1,
        type: 0,
        flds: [
          { ord: 0, name: 'Front' },
          { ord: 1, name: 'Back' },
        ],
        tmpls: [{ ord: 0, qfmt: '{{Front}}', afmt: '{{FrontSide}}<hr id=answer>{{Back}}' }],
      }
      db.exec({
        sql: 'INSERT INTO col VALUES(11,?,?)',
        bind: [JSON.stringify({ 1: model }), JSON.stringify({ 1: { id: 1, name: 'Sample' } })],
      })
      db.exec({ sql: 'INSERT INTO notes VALUES(1,1,?)', bind: ['front\u001fback'] })
      db.exec(
        'WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<10001) INSERT INTO cards SELECT 1,1,0 FROM seq',
      )
      expect(() => readDatabase(sqlite, sqlite.capi.sqlite3_js_db_export(db))).toThrow(/too large/)
      db.exec('DELETE FROM cards WHERE rowid>300')
      db.exec({ sql: 'UPDATE notes SET flds=?', bind: ['front\u001f' + 'a'.repeat(32000)] })
      expect(() => readDatabase(sqlite, sqlite.capi.sqlite3_js_db_export(db))).toThrow(/too large/)
    } finally {
      db.close()
    }
  }, 20000)

  it('refuses views in place of card data tables', () => {
    const db = new sqlite.oo1.DB(':memory:')
    try {
      db.exec(
        'CREATE TABLE col(ver,models,decks); CREATE VIEW cards AS SELECT 1 AS did; CREATE TABLE notes(id,mid,flds)',
      )
      expect(() => readDatabase(sqlite, sqlite.capi.sqlite3_js_db_export(db))).toThrow(/damaged/)
    } finally {
      db.close()
    }
  })
  it('will not substitute the compatibility placeholder for a broken newer collection', () => {
    const entries = unzipSync(bytes(decks[0]))
    delete entries['collection.anki21b']
    expect(() => extractDatabase(zipSync(entries))).toThrow(/version|missing/)
    entries['collection.anki21b'] = new Uint8Array([1, 2, 3])
    expect(() => extractDatabase(zipSync(entries))).toThrow(/damaged/)
  })
  it('rejects invalid archive lengths, paths, checksums and oversized inputs', () => {
    expect(() => extractDatabase(new Uint8Array(8))).toThrow()
    expect(() => extractDatabase(bytes(decks[0]).slice(0, -15))).toThrow()
    expect(() =>
      extractDatabase(zipSync({ '../collection.anki2': extractDatabase(bytes('basic-legacy1')) })),
    ).toThrow()
    const damaged = bytes(decks[0])
    damaged[100] ^= 1
    expect(() => extractDatabase(damaged)).toThrow(/damaged/)
    expect(() => extractDatabase(new Uint8Array(16 * 1024 * 1024 + 1))).toThrow(/16 MiB/)
  })
  it('rejects oversized Zstandard windows and extra frames before allocating or decompressing them', () => {
    const frame = unzipSync(bytes(decks[0]))['collection.anki21b']
    const joined = new Uint8Array(frame.length * 2)
    joined.set(frame)
    joined.set(frame, frame.length)
    expect(() => extractDatabase(zipSync({ 'collection.anki21b': joined }))).toThrow(/damaged/)
    frame[5] = 255
    expect(() => extractDatabase(zipSync({ 'collection.anki21b': frame }))).toThrow(/memory/)
  })
})

describe('plain card conversion', () => {
  it('ignores unknown templates and never drops an unsupported part of a card', () => {
    expect(
      recognize(['Front', 'Back'], [{ front: '{{Front}}<script></script>', back: '{{Back}}' }]),
    ).toBeUndefined()
    expect(convert(undefined, 0, 'q\u001fa', 'Deck')).toBe('model')
    expect(convert('basic', 1, 'q\u001fa', 'Deck')).toBe('model')
    expect(convert('basic', 0, 'q\u001f<br>', 'Deck')).toBe('incomplete')
    expect(convert('basic', 0, 'q\u001fa\u001fextra', 'Deck')).toBe('incomplete')
    expect(convert('cloze', 0, '{{c1::a {{c2::b}} }}\u001f', 'Deck')).toBe('cloze')
    expect(convert('cloze', 1, 'The {{c1::word}}\u001f', 'Deck')).toBe('cloze')
    for (const content of [
      '[sound:clip.mp3]',
      '<img src="https://example.invalid/a">',
      '<svg></svg>',
      '[latex]x[/latex]',
    ])
      expect(convert('basic', 0, 'Prompt\u001fAnswer ' + content, 'Deck')).toBe('media')
    for (const content of [
      '<script>x</script>',
      '<a href="https://example.invalid">Read this</a>',
      '<span style="display:none">secret</span>',
    ])
      expect(convert('basic', 0, 'Prompt\u001fAnswer ' + content, 'Deck')).toBe('markup')
  })
  it('decodes entities just once and preserves typography', () => {
    expect(
      convert('basic', 0, 'Take &#x3c0; &amp;lt; 4?\u001f<b>Yes</b> &mdash; &#960;.', 'Math'),
    ).toEqual({
      front: 'Take π &lt; 4?',
      back: 'Yes — π.',
      deck: 'Math',
    })
  })
})
