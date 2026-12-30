import { expect, it } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import { canIllustrate, exampleTrain } from '../src/maps/example'
import { appendSteps, newMap } from '../src/maps/model'
import { blank, exampleMapWarning, hasExamples, seed, starterOnly, toggleExamples } from '../src/seed'
import { putBoard } from '../src/studio/model'
import type { Board } from '../src/types'

it('offers the train once, before personal maps, and never overwrites an edited board', () => {
  const { data } = seed()
  const train = exampleTrain()
  expect(exampleTrain().id).toBe(train.id)
  expect(canIllustrate(data)).toBe(true)
  expect(canIllustrate(blank())).toBe(false)
  expect(canIllustrate(putBoard(data, newMap('Personal', 'hub')))).toBe(false)
  const renamed = putBoard(data, { ...train, title: 'My argument' })
  expect(canIllustrate(renamed)).toBe(false)
  const detached = putBoard(renamed, { ...train, title: 'New title', structure: undefined })
  expect(canIllustrate(detached)).toBe(false)
  expect(toggleExamples(detached).data.boards).toMatchObject([{ title: 'New title' }])
})

it('removes an untouched train with its starter notes even after a backup round trip', async () => {
  const { data, files } = seed()
  const original = putBoard(data, { ...exampleTrain(), created: 1 })
  const saved = await exportBackup(original, async (id) => files[id])
  const restored = (await parseBackup(saved)).data
  expect(starterOnly(restored)).toBe(true)
  expect(exampleMapWarning(restored)).toMatch(/removes the unchanged sample structure note/i)
  expect(exampleMapWarning(restored)).not.toMatch(/missing/i)
  const clean = toggleExamples(restored).data
  expect(clean.boards).toEqual([])
  expect(hasExamples(clean)).toBe(false)
  expect(canIllustrate(toggleExamples(clean).data)).toBe(true)
})

it('keeps the edited train and reconnects its original members when adding the examples again', () => {
  const { data } = seed()
  const train = exampleTrain()
  train.structure.steps[1].reason = 'My reason for the transition'
  const edited = putBoard(data, train)
  expect(starterOnly(edited)).toBe(false)
  expect(exampleMapWarning(edited)).toMatch(/edited sample structure note.*missing.*add examples again/i)
  const stripped = toggleExamples(edited).data
  expect(stripped.boards).toEqual(edited.boards.slice(1))
  expect(stripped.notes).toEqual([])
  expect(hasExamples(stripped)).toBe(false)
  const restored = toggleExamples(stripped).data
  expect(restored.boards?.filter((b) => b.id === train.id)).toEqual(stripped.boards)
  expect(canIllustrate(restored)).toBe(false)
  for (const step of train.structure.steps)
    expect(restored.notes.some((n) => n.id === step.noteId)).toBe(true)
})

it('preserves every kind of outline or Studio work, even without a rename', () => {
  const { data } = seed()
  const train = exampleTrain()
  const { steps } = train.structure
  const changes: Partial<Board>[] = [
    { structure: { ...train.structure, kind: 'hub' } },
    { structure: { ...train.structure, premise: 'A new question' } },
    { structure: { ...train.structure, steps: [...steps.slice(1), steps[0]] } },
    { structure: { ...train.structure, steps: steps.map((s) => ({ ...s, level: 0 })) } },
    { structure: { ...train.structure, steps: steps.slice(0, -1) } },
    { draft: 'An unpublished answer' },
    { first: 'An earlier attempt' },
    { last: 'A later attempt' },
    { hidden: true, recall: 'Still thinking' },
    { items: [{ id: 'pin', title: 'A complication', lane: 'challenge' }] },
    { resultId: 'published' },
    { publication: { material: 'm', response: 'r', includeOutline: true } },
  ]
  for (const change of changes) {
    const edited = { ...train, ...change }
    expect(toggleExamples({ ...data, boards: [edited] }).data.boards).toEqual([edited])
  }
})

it('protects personal maps even with identical sample content and distinguishes the sample board', () => {
  const { data } = seed()
  const personal = { ...exampleTrain(), id: 'my-own-copy' }
  expect(exampleMapWarning(data)).toBe('')
  const mixed = putBoard(data, personal)
  expect(exampleMapWarning(mixed)).toMatch(/missing.*add examples again/i)
  expect(exampleMapWarning(mixed)).not.toMatch(/sample structure note/i)
  expect(toggleExamples(mixed).data.boards?.map((b) => b.id)).toEqual([personal.id])
  const mapped = putBoard(data, appendSteps(data.boards[0], ['idea-0']))
  expect(exampleMapWarning(mapped)).toMatch(/missing.*add examples again/i)
  expect(toggleExamples(mapped).data.boards).toEqual(mapped.boards)
})

it('requires the actual route notes and their guides before offering the sample structure note', () => {
  const { data } = seed()
  const personal = { ...data.notes[0], body: 'My own reconstruction' }
  expect(canIllustrate({ ...data, notes: [personal, ...data.notes.slice(1)] })).toBe(false)
  expect(canIllustrate({ ...data, books: [] })).toBe(false)
  expect(
    canIllustrate({ ...data, books: [{ ...data.books[0], title: 'Mine' }, ...data.books.slice(1)] }),
  ).toBe(false)
  const other = { ...data.books[0], id: 'guide-personal' }
  expect(
    canIllustrate({
      ...data,
      books: [other, ...data.books],
      notes: data.notes.map((n) => ({ ...n, source: { ...n.source!, bookId: other.id } })),
    }),
  ).toBe(false)
})

it('warns about links to actual removals only and preserves writing on the original Studio board', () => {
  const { data } = seed()
  const edited = { ...data.boards[0], draft: 'An original argument' }
  const personal = newMap('My outline', 'hub', ['idea-personal', 'idea-0'])
  const notes = [{ ...data.notes[0], title: 'My replacement' }, ...data.notes.slice(1)]
  expect(exampleMapWarning({ ...data, notes, boards: [personal] })).toBe('')
  const result = toggleExamples({ ...data, notes, boards: [edited, personal] })
  expect(result.data.boards).toEqual([edited, personal])
  expect(hasExamples(result.data)).toBe(false)
})
