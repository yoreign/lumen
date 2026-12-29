import { fixtureArchive } from './backup-fixture'
import { describe, expect, it } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import { seed } from '../src/seed'
import { demo, lessons } from '../src/lab/lessons'
import { advance, emptyTrial, keepWork, newComparison } from '../src/lab/model'
import {
  dueAt,
  maxWriting,
  methods,
  readings,
  required,
  stages,
  type Field,
  type Stage,
  type Trial,
} from '../src/lab/records'
import { comparisonSchema, sampleSchema } from '../src/lab/validation'

const start = Date.UTC(2026, 0, 5, 9)
const day = 86_400_000
const run = () => newComparison(start, () => 0.999)

// Build real snapshots through the same transitions used by the session form.
function through(trial: Trial, target: Stage, now = start) {
  for (const stage of stages.slice(0, stages.indexOf(target))) {
    const text = { ...trial.text }
    for (const key of required(trial)) text[key] = 'My response to ' + key
    if (stage === 'rest') now = dueAt(trial)
    if (stage === 'score')
      trial = {
        ...trial,
        grades: { fact: 'Yes', explanation: 'Partial', connection: 'Missed', application: 'Yes' },
      }
    trial = advance({ ...trial, text }, now)
    now += 60_000
  }
  expect(trial.stage).toBe(target)
  return trial
}

it('keeps the two-paragraph walkthrough separate from all eight assignable lessons', () => {
  expect(lessons.map((l) => l.id).sort()).toEqual([...readings].sort())
  for (const l of [demo, ...lessons]) expect(l.body.split('\n\n')).toHaveLength(2)
  const comparison = run()
  expect(sampleSchema.safeParse(comparison.trials[0]).success).toBe(false)
  comparison.trials[0] = emptyTrial('display', comparison.trials[0].mode)
  expect(comparisonSchema.safeParse(comparison).success).toBe(false)
})

describe.each(methods)('%s', (mode) => {
  it('restores each sample phase, including an unfinished response or self-rating', () => {
    for (const stage of stages) {
      const t = through(emptyTrial('display', mode), stage)
      const key = required(t)[0]
      if (key) t.text[key] = '  '
      if (stage === 'score') t.grades.fact = 'Partial'
      expect(sampleSchema.parse(JSON.parse(JSON.stringify(t)))).toEqual(t)
      if (t.tested !== undefined) expect(t.tested).toBe(t.studied)
    }
    const result = through(emptyTrial('display', mode), 'result')
    expect(sampleSchema.safeParse({ ...result, savedId: 'copy' }).success).toBe(false)
  })

  it('requires all earlier answers for the selected routine', () => {
    const result = through(emptyTrial('display', mode), 'result')
    const fields: Field[] = [
      'first',
      'second',
      'bridge',
      'tryFirst',
      'fact',
      'explanation',
      'connection',
      'application',
    ]
    if (mode === 'desk' || mode === 'studio') fields.push('prompt')
    if (mode === 'desk') fields.push('another')
    if (mode !== 'studio') fields.push('trySecond')
    for (const field of fields) {
      const text = { ...result.text, [field]: '   ' }
      expect(sampleSchema.safeParse({ ...result, text }).success, field).toBe(false)
    }
  })
})

it('rejects ratings or saved notes before their stage, incomplete results and invalid times', () => {
  const comparison = run()
  const ready = comparison.trials[0]
  const rest = through(ready, 'rest')
  const recall = through(ready, 'recall')
  const score = through(ready, 'score')
  const result = through(ready, 'result')
  const incomplete = { ...result.grades }
  delete incomplete.application
  const invalid: Trial[] = [
    { ...ready, grades: { fact: 'Yes' } },
    { ...rest, started: rest.studied },
    { ...rest, practiceAt: undefined },
    { ...rest, text: { ...rest.text, trySecond: '' } },
    { ...recall, tested: dueAt(recall) - 1 },
    { ...recall, completed: recall.tested },
    { ...recall, text: { ...recall.text, fact: 'x'.repeat(maxWriting + 1) } },
    { ...score, savedId: 'too-early' },
    { ...result, grades: incomplete },
    { ...result, text: {} },
  ]
  for (const t of invalid) {
    comparison.trials[0] = t
    expect(comparisonSchema.safeParse(comparison).success, t.stage).toBe(false)
  }
})

it('requires studies in sequence but lets delayed checks overlap new study', () => {
  const comparison = run()
  const [first, second] = comparison.trials
  comparison.trials[1] = through(second, 'read', start + day)
  expect(comparisonSchema.safeParse(comparison).success).toBe(false)
  comparison.trials[0] = through(first, 'check')
  expect(comparisonSchema.safeParse(comparison).success).toBe(false)
  comparison.trials[0] = through(first, 'rest')
  expect(comparisonSchema.parse(comparison)).toEqual(comparison)
  comparison.trials[0] = through(first, 'recall')
  expect(comparisonSchema.parse(comparison)).toEqual(comparison)
})

it('requires a fresh lesson each time and a mirrored second week', () => {
  const comparison = run()
  const first = comparison.trials[0]
  const last = comparison.trials.at(-1)!
  const swapped = run()
  swapped.trials[1].mode = first.mode
  swapped.trials[6].mode = first.mode
  expect(comparisonSchema.safeParse(swapped).success).toBe(false)
  last.mode = comparison.trials[1].mode
  expect(comparisonSchema.safeParse(comparison).success).toBe(false)
  last.mode = first.mode
  last.lesson = first.lesson
  expect(comparisonSchema.safeParse(comparison).success).toBe(false)
})

it('round-trips a saved result, partial checks and a study draft through a portable v4 backup', async () => {
  const { data, files } = seed()
  const baseline = await exportBackup(data, async (id) => files[id])
  expect(await baseline.slice(0, 8).text()).toBe('LUMEN-3\n')
  expect((await parseBackup(baseline)).data.comparison).toBeUndefined()

  const comparison = run()
  const [first, second, third, fourth] = comparison.trials
  comparison.trials[0] = through(first, 'result')
  comparison.trials[1] = through(second, 'score', start + day)
  comparison.trials[1].grades.fact = 'Partial'
  comparison.trials[1].text.revision = 'Correction in progress'
  comparison.trials[2] = through(third, 'recall', start + 2 * day)
  comparison.trials[2].text.fact = 'I don’t recall.'
  comparison.trials[3] = through(fourth, 'practice', start + 3 * day)
  comparison.trials[3].text.tryFirst = 'My unfinished answer…'
  comparison.trials[3].support = 'second'
  const saved = keepWork({ ...data, comparison }, comparison.id, 0, true, start + 5 * day)
  const backup = await exportBackup(saved, async (id) => files[id])
  expect(await backup.slice(0, 8).text()).toBe('LUMEN-4\n')
  const copy = (await parseBackup(backup)).data
  expect(copy.comparison).toEqual(saved.comparison)
  expect(copy.cards.at(-1)?.noteId).toBe(copy.comparison!.trials[0].savedId)
  expect(copy.notes.at(-1)?.body).toContain('My response to application')
  delete copy.comparison!.trials[0].text.application
  await expect(exportBackup(copy, async (id) => files[id])).rejects.toThrow(/Invalid/)
  await expect(parseBackup(await fixtureArchive(copy, files))).rejects.toThrow(/Invalid/)
})
