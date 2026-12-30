import 'fake-indexeddb/auto'
import { it, expect } from 'vitest'
import { openLibrary } from '../src/store'
import { seed, toggleExamples } from '../src/seed'
import { deleteNote } from '../src/versions'
import { start, open, submit, grade, clear, delayMs } from '../src/forecast/model'
import { exportBackup, recoveryBackup, parseBackup } from '../src/backup'
import { fixtureArchive } from './backup-fixture'

const question = {
  id: 'check-1',
  noteId: 'idea-0',
  cue: 'What mattered?',
  reference: 'Safety first',
  prediction: 'unsure',
} as const
const waiting = start(undefined, question, 1000)!
const answering = open(waiting, question.id, 1000 + delayMs)
const grading = submit(answering, question.id, 'Safety', 1500 + delayMs)
const result = grade(grading, question.id, 'partial', 'none', 1800 + delayMs)
const complete = clear(result, question.id)

// Format checks use an older library without the optional map outline.
function earlierLibrary() {
  const library = seed()
  for (const board of library.data.boards) delete board.structure
  return library
}

it('carries every check stage and its references through full backups and recovery', async () => {
  const { data, files } = earlierLibrary()
  expect(data.notes.some((n) => n.id === question.noteId)).toBe(true)
  for (const forecast of [waiting, answering, grading, result, complete]) {
    const state = { ...data, forecast }
    const file = await exportBackup(state, async (id) => files[id])
    expect(await file.slice(0, 8).text()).toBe('LUMEN-5\n')
    const restored = await parseBackup(file)
    expect(restored.data).toEqual(state)
    const recovery = await recoveryBackup(state, async () => {
      throw Error('offline')
    })
    const recovered = await parseBackup(recovery)
    expect(recovered.data.books).toHaveLength(0)
    expect(recovered.data.forecast).toEqual(forecast)
  }
  const ordinary = await exportBackup(data, async (id) => files[id])
  expect(await ordinary.slice(0, 8).text()).toBe('LUMEN-3\n')
  expect((await parseBackup(ordinary)).data.forecast).toBeUndefined()
})

it('rejects downgraded file versions, impossible stages and a lost note even with intact attachments', async () => {
  const { data, files } = earlierLibrary()
  const state = { ...data, forecast: waiting }
  await expect(parseBackup(await fixtureArchive(state, files, 4))).rejects.toThrow()
  for (const broken of [
    { ...state, notes: [] },
    { ...state, forecast: { ...waiting, active: { ...waiting.active!, created: -1 } } },
    { ...state, forecast: { ...result, totals: waiting.totals } },
  ]) {
    await expect(exportBackup(broken, async (id) => files[id])).rejects.toThrow(/Invalid/)
    await expect(parseBackup(await fixtureArchive(broken, files))).rejects.toThrow()
  }
})

it('clears saved passages when closing or deleting an example, and keeps the scores', () => {
  const { data } = seed()
  const state = { ...data, forecast: result }
  expect(deleteNote(state, question.noteId).forecast).toEqual(complete)
  expect(toggleExamples(state).data.forecast).toEqual(complete)
  expect(deleteNote(state, 'idea-1').forecast).toEqual(result)
  expect(JSON.stringify(complete)).not.toContain(question.reference)
  expect(JSON.stringify(complete)).not.toContain(question.cue)
})

it('commits the response once across tabs, keeps the scheduler identical, and resets', async () => {
  const a = await openLibrary()
  const initial = a.snapshot().data
  const b = await openLibrary()
  const before = b.snapshot().data
  const save = (forecast: typeof result | undefined) =>
    a.restore(a.snapshot().data, { ...initial, forecast }, {})
  try {
    for (const forecast of [waiting, answering, grading, result, complete, undefined]) {
      expect(await save(forecast)).toBe('saved')
      const c = await openLibrary()
      const next = c.snapshot().data
      c.close()
      expect(next.forecast).toEqual(forecast)
      expect(next.cards).toEqual(initial.cards)
      expect(next.logs).toEqual(initial.logs)
      expect(next.dailyNew).toEqual(initial.dailyNew)
      expect(next.notes).toEqual(initial.notes)
    }
    expect(await b.restore(before, { ...before, forecast: grading }, {})).toBe('changed')
  } finally {
    a.close()
    b.close()
  }
})

it('marks all fields an earlier Lumen release could silently drop, while still reading earlier backups', async () => {
  const { data, files } = earlierLibrary()
  const note = { ...data.notes[0], question: 'Which cue matters?' }
  for (const item of [
    { ...data, notes: [note] },
    { ...data, noteHistory: [{ kind: 'edit' as const, note, id: 'older', at: 1 }] },
    {
      ...data,
      boards: [
        { ...data.boards![0], publication: { material: 'cue', response: 'idea', includeOutline: true } },
      ],
    },
    ...[{ opened: 100 }, { pinned: false }, { finished: true }, { shelves: ['math'] }].map((change) => ({
      ...data,
      books: [{ ...data.books[0], ...change }],
    })),
  ]) {
    const file = await exportBackup(item, async (id) => files[id])
    expect(await file.slice(0, 8).text()).toBe('LUMEN-5\n')
    expect((await parseBackup(file)).data).toEqual(item)
    expect((await parseBackup(await fixtureArchive(item, files, 3))).data).toEqual(item)
  }
  await expect(parseBackup(new Blob(['LUMEN-10\n']))).rejects.toThrow(/newer/)
})
