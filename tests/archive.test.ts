import { readFileSync } from 'node:fs'
import { crc32 } from 'node:zlib'
import { expect, it } from 'vitest'
import { backupCodec, estimateBackup, exportBackup, parseBackup } from '../src/backup'
import { start } from '../src/forecast/model'
import { methods, readings, type Comparison } from '../src/lab/records'
import { seed } from '../src/seed'
import type { Library } from '../src/types'

const tiny = backupCodec({ legacyBytes: 1, frameRows: 2, frameBytes: 512 })
const get = async () => {
  throw Error('Unexpected attachment')
}
const comparison: Comparison = {
  version: 1,
  id: 'trial',
  started: 1,
  trials: readings.map((lesson, i) => ({
    lesson,
    mode: methods[Math.min(i, readings.length - 1 - i)],
    stage: 'ready',
    text: {},
    grades: {},
  })),
}
const prose = 'a\u0000\u007f\u0080\u07ff\u0800漢😀\ud800\n\r\t"\\\\",{[:]}'.repeat(2)
function library(version = 2): Library {
  // Property order follows the original serializer, independent of the codec.
  return {
    books: [],
    notes: Array.from({ length: 3 }, (_, i) => ({
      id: 'n' + i,
      title: 'A place ' + i,
      body: prose,
      ...(version === 5 && i === 0 ? { question: 'Where?' } : {}),
      tags: [],
      links: [],
      updated: 2,
      created: 1,
    })),
    cards: [],
    logs: Array.from({ length: 7 }, (_, i) => ({
      id: 'l' + i,
      cardId: 'c',
      deck: 'Math',
      at: 1234567890123,
      grade: 3 as const,
      elapsed: 20,
      introduced: false,
    })),
    highlights: [],
    positions: { n0: { x: 0, y: 1 }, n1: { x: 2, y: -1 }, n2: { x: 2, y: 2 } },
    ...(version === 4 ? { comparison } : {}),
    ...(version === 3 ? { dailyNew: null } : {}),
  }
}
function word(n: number) {
  const buf = Buffer.alloc(4)
  buf.writeUInt32BE(n)
  return buf
}
function seal(parts: Uint8Array[]) {
  const body = Buffer.concat(parts)
  return new Blob([body, word(crc32(body))])
}

it.each([2, 3, 4, 5])(
  'preserves v%i bytes through the exact UTF-8 threshold and upgrades one byte later',
  async (version) => {
    const data = library(version)
    const header = Buffer.from(JSON.stringify({ version, sizes: [], data }))
    const expected = seal([Buffer.from('LUMEN-' + version + '\n'), word(header.length), header])
    const atLimit = backupCodec({ legacyBytes: header.length, frameRows: 2, frameBytes: 512 })
    for (const file of [await exportBackup(data, get), await atLimit.exportBackup(data, get)])
      expect(await file.arrayBuffer()).toEqual(await expected.arrayBuffer())
    expect(await estimateBackup(data)).toMatchObject({
      bytes: header.length,
      rows: 13 + (version === 3 || version === 4 ? 1 : 0),
      version,
    })
    const over = backupCodec({ legacyBytes: header.length - 1, frameRows: 2, frameBytes: 512 })
    const file = await over.exportBackup(data, get)
    expect(await file.slice(0, 8).text()).toBe('LUMEN-6\n')
    expect(await over.estimateBackup(data)).toMatchObject({ bytes: file.size - 12, version: 6 })
    expect((await parseBackup(file)).data).toEqual(data)
  },
)

it('round-trips large drafts, history, checks, a shared image and original books in order', async () => {
  const { data, files } = seed()
  const png = readFileSync('public/icon-192.png')
  const figure = { id: 'fig-a', width: 192, height: 192, masks: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.3 }] }
  data.cards[0].figure = figure
  data.cards[2].figure = { ...figure, cue: 'A second detail' }
  files[figure.id] = new Blob([png], { type: 'image/png' })
  const note = data.notes[0]
  data.noteHistory = [
    { id: 'past', kind: 'edit', note: { ...note, question: 'An earlier question' }, at: 1 },
  ]
  data.flow = { noteId: note.id, step: 1, started: 1, draft: prose.repeat(800) }
  data.dailyNew = null
  data.comparison = comparison
  data.forecast = start(
    undefined,
    { id: 'f', noteId: note.id, cue: 'When?', reference: 'Tomorrow', prediction: 'likely' },
    1,
  )
  const written: number[] = [],
    read: number[] = []
  const file = await tiny.exportBackup(
    data,
    async (id) => files[id],
    (n) => written.push(n),
  )
  const result = await tiny.parseBackup(file, (n) => read.push(n))
  expect(result.data).toEqual(data)
  expect(Object.keys(result.files)).toEqual([...data.books.map((b) => b.id), figure.id])
  for (const id of Object.keys(files))
    expect(await result.files[id].arrayBuffer()).toEqual(await files[id].arrayBuffer())
  const projected = await tiny.estimateBackup(data)
  expect(projected.files).toBe(data.books.length + 1)
  expect(projected.bytes).toBeGreaterThanOrEqual(
    file.size - 12 - Object.values(files).reduce((sum, b) => sum + b.size, 0),
  )
  for (const steps of [written, read]) expect(steps.at(-1)).toBe(1)
  const recovery = await tiny.recoveryBackup(data, async (id) => {
    if (id === data.books[0].id) throw Error('missing')
    return files[id]
  })
  const recovered = await tiny.parseBackup(recovery)
  expect(recovered.data).toEqual({ ...data, books: data.books.slice(1) })
  expect(await recovered.files[figure.id].arrayBuffer()).toEqual(await files[figure.id].arrayBuffer())
  const damaged = Buffer.from(await file.arrayBuffer())
  damaged[damaged.length - 7] ^= 1
  await expect(parseBackup(new Blob([damaged]))).rejects.toThrow(/unchanged/)
})

it('rejects an unencodable record, duplicate or exhausted budget on both projection and export', async () => {
  const data = library()
  for (const [policy, reason] of [
    [{ rows: 12 }, /records/],
    [{ rowBytes: 100 }, /notes/],
    [{ metadataBytes: 700 }, /limit/],
    [{ frames: 6 }, /limit/],
  ] as const) {
    const codec = backupCodec({ legacyBytes: 1, ...policy })
    const usage = await codec.estimateBackup(data)
    expect(usage.error).toMatch(reason)
    expect(usage.version).toBeNull()
    await expect(codec.exportBackup(data, get)).rejects.toThrow(reason)
    await expect(codec.parseBackup(await tiny.exportBackup(data, get))).rejects.toThrow(/unchanged/)
  }
  data.logs.at(-1)!.id = data.logs[0].id
  await expect(tiny.exportBackup(data, get)).rejects.toThrow(/Invalid/)
  expect((await tiny.estimateBackup(data)).error).toMatch(/Invalid/)
})

it('distinguishes a dense record from punctuation inside prose on both paths', async () => {
  const data = library()
  const entry = data.notes[1]
  entry.body = '"{\\:,[]}'.repeat(12_000)
  const restored = await tiny.parseBackup(await tiny.exportBackup(data, get))
  expect(restored.data.notes[1].body).toBe(entry.body)
  // Distinct topics keep the record dense after topic deduplication.
  entry.tags = Array.from({ length: 65_536 }, (_, i) => 'x' + i)
  await expect(tiny.exportBackup(data, get)).rejects.toThrow(/Record 2.*notes/)
  expect((await tiny.estimateBackup(data)).error).toMatch(/complex/)
  const dense = frame(2, 1, JSON.stringify(entry))
  const input = archive([...empty.slice(0, 2), dense, ...empty.slice(3)])
  await expect(tiny.parseBackup(input)).rejects.toThrow(/unchanged/)
})

it('rejects different files that would acquire the same ID during migration', async () => {
  const { data } = seed()
  const id = '0123456789abcdef0123456789abcdef'
  data.cards[0].figure = { id, width: 64, height: 64, masks: [] }
  data.cards[1].figure = { ...data.cards[0].figure, id: 'fig-' + id }
  await expect(tiny.exportBackup(data, get)).rejects.toThrow(/Conflicting image/)
  expect((await tiny.estimateBackup(data)).version).toBeNull()
})

// Independent v6 frames with valid CRCs. Failures must reach the framing,
// record and cross-record checks even when the transport is intact.
function frame(code: number, rows = 0, value: string | Buffer = '', bytes = Buffer.byteLength(value)) {
  return Buffer.concat([Buffer.of(code), word(rows), word(bytes), Buffer.from(value)])
}
function archive(frames: Buffer[], rest = Buffer.alloc(0)) {
  return seal([Buffer.from('LUMEN-6\n'), word(frames.length), ...frames, rest])
}
const empty = [0, 1, 2, 3, 4, 5, 6].map((code) => frame(code))
it('bounds declarations, rejects invalid UTF-8, unknown fields and truncated or reordered sections', async () => {
  expect((await tiny.parseBackup(archive(empty))).data).toEqual({
    books: [],
    notes: [],
    cards: [],
    logs: [],
    highlights: [],
    positions: {},
  })
  const invalidText = Buffer.from(JSON.stringify(library().notes[0]))
  invalidText[invalidText.indexOf('place')] = 255
  for (const bad of [
    new Blob(['LUMEN-6\n']),
    seal([Buffer.from('LUMEN-6\n'), word(0xffffffff)]),
    archive(empty.slice(1)),
    archive([...empty, frame(3)]),
    archive([...empty, frame(99)]),
    archive([...empty, frame(9, 1, 'null'), frame(9, 1, '4')]),
    archive(empty, Buffer.of(1)),
    archive([...empty.slice(0, 2), frame(2, 1, invalidText), ...empty.slice(3)]),
    archive([...empty.slice(0, 2), frame(2, 1, 'x', 0xffffffff), ...empty.slice(3)]),
    archive([...empty.slice(0, 2), frame(2, 3, '{},{},{}'), ...empty.slice(3)]),
    archive([...empty.slice(0, 2), frame(2, 0xffffffff, '{}'), ...empty.slice(3)]),
    archive([...empty.slice(0, 2), frame(2, 1, '['.repeat(35) + ']'.repeat(35)), ...empty.slice(3)]),
  ])
    await expect(tiny.parseBackup(bad)).rejects.toThrow(/unchanged/)
  await expect(parseBackup(new Blob(['LUMEN-10\n']))).rejects.toThrow(/newer/)
})
it('validates counts, cross-frame uniqueness, position keys, history and file coverage', async () => {
  const { notes, logs } = library()
  const log = frame(4, 1, JSON.stringify(logs[0]))
  const pos = '"a":{"x":1,"y":2}'
  const history = Array.from({ length: 51 }, (_, i) =>
    frame(10, 1, JSON.stringify({ id: 'v' + i, note: notes[0], at: 1, kind: 'delete' })),
  )
  for (const bad of [
    [...empty.slice(0, 4), log, log, ...empty.slice(5)],
    [...empty.slice(0, 6), frame(6, 1, pos), frame(6, 1, pos)],
    [...empty.slice(0, 6), frame(6, 2, pos + ',' + pos)],
    [...empty.slice(0, 6), frame(6, 1, pos + ',' + pos)],
    [...empty.slice(0, 6), frame(6, 1, '"__proto__":{"x":1,"y":2}')],
    [frame(0, 1, '5'), ...empty.slice(1)],
    [...empty, ...history],
  ])
    await expect(tiny.parseBackup(archive(bad))).rejects.toThrow(/unchanged/)
})

it('preserves custom questions in unfinished sessions and protects them from older readers', async () => {
  const data = library()
  data.flow = {
    noteId: 'n0',
    step: 3,
    started: 111,
    draft: 'An observation.',
    first: 'Earlier response.',
    laterQuestion: 'Which observation would change this conclusion?',
  }
  for (const codec of [tiny, backupCodec()]) {
    const file = await codec.exportBackup(data, get)
    expect(await file.slice(0, 8).text()).toBe('LUMEN-7\n')
    expect(await codec.estimateBackup(data)).toMatchObject({ version: 7, bytes: file.size - 12 })
    expect((await parseBackup(file)).data).toEqual(data)
    const earlier = seal([Buffer.from('LUMEN-6\n'), Buffer.from(await file.slice(8, -4).arrayBuffer())])
    await expect(parseBackup(earlier)).rejects.toThrow(/unchanged/)
    const corrupt = new Blob([file.slice(0, -4), word(0)])
    await expect(parseBackup(corrupt)).rejects.toThrow(/unchanged/)
  }
  // Clearing an auto-suggestion is an intentional choice as well.
  data.flow.laterQuestion = ''
  const empty = await exportBackup(data, get)
  expect((await parseBackup(empty)).data.flow?.laterQuestion).toBe('')
  delete data.flow.laterQuestion
  expect(await estimateBackup(data)).toMatchObject({ version: 2 })
  expect(await tiny.estimateBackup(data)).toMatchObject({ version: 6 })
})
