import { crc32 } from 'node:zlib'
import { expect, it } from 'vitest'
import { estimateBackup, exportBackup, parseBackup, recoveryBackup } from '../src/backup'
import { blank, seed } from '../src/seed'
import type { Board, Library, Note, Structure } from '../src/types'
import { deleteNote, restoreVersion } from '../src/versions'
import { fixtureArchive } from './backup-fixture'

const note: Note = {
  id: 'n',
  title: 'An observation',
  body: 'Testing a claim',
  tags: [],
  links: [],
  created: 1,
  updated: 2,
}
const history = { id: 'h', kind: 'delete' as const, at: 3, note }
const board: Board = { id: 'b', title: 'Evidence', items: [], draft: '', created: 1, updated: 3 }
const hub: Structure = { kind: 'hub', steps: [] }
const noFiles = async () => {
  throw Error('Unavailable')
}

// One row in an otherwise empty, independently checksummed framed archive.
// Both malformed data and downgraded headers must reach the schema checks.
const codes = { notes: 2, noteHistory: 10, boards: 11 }
type Field = keyof typeof codes
function word(n: number) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(n)
  return bytes
}
function framed(field: Field, row: unknown, version: 7 | 8) {
  const code = codes[field]
  const fields = [0, 1, 2, 3, 4, 5, 6]
  if (code > 6) fields.push(code)
  const frames = fields.map((id) => {
    const payload = Buffer.from(id === code ? JSON.stringify(row) : '')
    return Buffer.concat([Buffer.of(id), word(Number(id === code)), word(payload.length), payload])
  })
  const body = Buffer.concat([Buffer.from('LUMEN-' + version + '\n'), word(fields.length), ...frames])
  return new Blob([body, word(crc32(body))])
}

it('uses v8 for each field in isolation, including explicit defaults and history alone', async () => {
  const cases: [Field, unknown][] = [
    ['notes', { ...note, role: 'main' }],
    ['notes', { ...note, filed: false }],
    ['noteHistory', { ...history, note: { ...note, role: 'reference' } }],
    ['noteHistory', { ...history, kind: 'edit', note: { ...note, filed: true } }],
    ['boards', { ...board, structure: hub }],
  ]
  for (const [field, row] of cases) {
    const data: Library = { ...blank(), [field]: [row] }
    const file = await exportBackup(data, noFiles)
    expect(await file.slice(0, 8).text()).toBe('LUMEN-8\n')
    expect(await estimateBackup(data)).toMatchObject({ version: 8, bytes: file.size - 12 })
    expect((await parseBackup(file)).data).toEqual(data)
    expect((await parseBackup(framed(field, row, 8))).data).toEqual(data)
    await expect(parseBackup(framed(field, row, 7))).rejects.toThrow(/unchanged/)
    await expect(parseBackup(await fixtureArchive(data, {}, 5))).rejects.toThrow(/unchanged/)
  }
})

it('keeps prior formats when no role, filing decision or outline is present', async () => {
  const data = { ...blank(), notes: [{ ...note, role: undefined, filed: undefined }] }
  expect(await estimateBackup(data)).toMatchObject({ version: 2 })
  const old = { ...data, noteHistory: [history], boards: [{ ...board, structure: undefined }] }
  expect(await estimateBackup(old)).toMatchObject({ version: 3 })
  expect((await parseBackup(await fixtureArchive(old, {}))).data).toEqual(old)
})

it('keeps a deleted step in place across backup, recovery and note restoration', async () => {
  const { data, files } = seed()
  const [first, second] = data.notes
  first.role = 'main'
  second.role = 'fleeting'
  second.filed = true
  data.flow = { noteId: first.id, started: 1, step: 2, draft: 'Claim', laterQuestion: 'Why?' }
  const steps = [
    { noteId: first.id },
    { noteId: second.id, level: 1, reason: 'Evidence for the claim' },
    { noteId: 'gone', level: 0, reason: 'Still missing' },
  ]
  data.boards[0].structure = { kind: 'train', premise: 'What follows?', steps }
  const deleted = deleteNote(data, second.id)
  const full = await exportBackup(deleted, async (id) => files[id])
  const recovery = await recoveryBackup(deleted, noFiles)
  for (const file of [full, recovery]) {
    expect(await file.slice(0, 8).text()).toBe('LUMEN-8\n')
    const restored = (await parseBackup(file)).data
    expect(restored).toEqual(file === full ? deleted : { ...deleted, books: [] })
    const previous = restoreVersion(restored, restored.noteHistory![0])
    expect(previous.note).toMatchObject({ id: second.id, role: 'fleeting', filed: true })
    expect(previous.data.boards![0].structure?.steps).toEqual(steps)
  }
})

const outline = Array.from({ length: 500 }, (_, i) => ({ noteId: 'step-' + i, level: i % 6 }))
it('accepts 500 unique steps, all six levels and text at both length limits', async () => {
  const steps = outline.map((step) => ({ ...step, reason: 'r'.repeat(2000) }))
  const structure = { ...hub, premise: 'p'.repeat(4000), steps }
  const data = { ...blank(), boards: [{ ...board, structure }] }
  expect((await parseBackup(await exportBackup(data, noFiles))).data).toEqual(data)
})

async function rejects(field: Field, row: unknown) {
  const data: Library = { ...blank(), [field]: [row] }
  expect(await estimateBackup(data)).toMatchObject({ version: null })
  await expect(exportBackup(data, noFiles)).rejects.toThrow(/Invalid library metadata/)
  await expect(parseBackup(framed(field, row, 8))).rejects.toThrow(/unchanged/)
}

it('rejects malformed roles and filing state in live and historical notes', async () => {
  for (const change of [{ role: 'other' }, { role: null }, { filed: 'false' }, { filed: 1 }]) {
    const broken = { ...note, ...change }
    await rejects('notes', broken)
    await rejects('noteHistory', { ...history, note: broken })
  }
})

it('rejects invalid map fields, duplicate IDs, overlong content and impossible outlines', async () => {
  const step = { noteId: 'n' }
  for (const structure of [
    { kind: 'hub' },
    { ...hub, kind: 'timeline' },
    { ...hub, premise: 'x'.repeat(4001) },
    { ...hub, steps: [...outline, step] },
    { ...hub, steps: [step, { noteId: 'm' }, step] },
    { ...hub, steps: [{ noteId: '__proto__' }] },
    { ...hub, steps: [{ ...step, reason: 'x'.repeat(2001) }] },
    { ...hub, steps: [{ ...step, level: 1 }] },
    { ...hub, steps: [{ ...step, level: -1 }] },
    { ...hub, steps: [{ ...step, level: 0.5 }] },
    { ...hub, steps: [step, { noteId: 'm', level: 2 }] },
    { ...hub, steps: [...outline.slice(0, 6), { ...step, level: 6 }] },
  ])
    await rejects('boards', { ...board, structure })
})
