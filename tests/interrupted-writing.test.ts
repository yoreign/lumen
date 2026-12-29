import { it, expect } from 'vitest'
import { changedWriting, describeChanges, resumeWriting } from '../src/storage/interrupted'
import type { Library } from '../src/types'
import { seed } from '../src/seed'

function fixture() {
  const { data } = seed()
  const saved: Library = {
    ...data,
    flow: {
      started: 3,
      step: 3,
      passage: { bookId: 'one', page: 1, quote: 'Internal quotation', start: 1, end: 5 },
      draft: 'Earlier',
      title: 'Earlier title',
    },
  }
  const next: Library = {
    ...saved,
    flow: {
      ...saved.flow!,
      draft: 'My newer answer.',
      title: 'A title',
      laterQuestion: 'When should I change my strategy?',
    },
  }
  return { saved, next }
}

it('the interruption packet includes only changed writing and no book or review material', () => {
  const { saved, next } = fixture()
  expect(changedWriting(saved, saved)).toEqual([])
  const entries = changedWriting(saved, next)
  expect(entries).toHaveLength(1)
  const item = entries[0]
  const text = describeChanges(item)
  expect(text).toContain('A title')
  expect(text).toContain('My newer answer.')
  expect(text).toContain('When should I change my strategy?')
  expect(JSON.stringify(item)).not.toContain('Internal quotation')
  const recovered = resumeWriting(saved, item)
  expect(recovered?.data).toEqual(next)
  expect(recovered?.data.logs).toBe(saved.logs)
  expect(resumeWriting(next, item)).toBeUndefined()
  const midway = { ...saved, flow: { ...next.flow!, draft: saved.flow!.draft } }
  expect(resumeWriting(midway, item)?.data).toEqual(next)
  expect(saved.flow?.draft).toBe('Earlier')
})

it('never resumes into a deleted, redirected, advanced or conflicting session', () => {
  const { saved, next } = fixture()
  const [item] = changedWriting(saved, next)
  expect(resumeWriting({ ...saved, flow: undefined }, item)).toBeUndefined()
  for (const change of [
    { draft: 'Changed elsewhere' },
    { step: 4 },
    { step: 1 },
    { started: 4 },
    { laterQuestion: 'New prompt' },
    { passage: { ...saved.flow!.passage!, start: 2 } },
    { link: 'new' },
  ])
    expect(resumeWriting({ ...saved, flow: { ...saved.flow!, ...change } }, item)).toBeUndefined()
  const maliciousPart = { field: 'passage', text: 'replacement' }
  expect(resumeWriting(saved, { ...item, parts: [maliciousPart as never] })).toBeUndefined()
})

it('isolates writing from memory from the draft it conceals and unrelated boards', () => {
  const { saved } = fixture()
  const board = { ...saved.boards![0], draft: 'Earlier synthesis.', hidden: true, recall: '' }
  const initial = { ...saved, boards: [board] }
  const live = { ...initial, boards: [{ ...board, recall: 'I remember.' }] }
  const [item] = changedWriting(initial, live)
  expect(describeChanges(item)).toContain('I remember.')
  expect(JSON.stringify(item)).not.toContain('Earlier synthesis.')
  expect(resumeWriting({ ...initial, boards: [{ ...board, hidden: false }] }, item)).toBeUndefined()
  expect(
    resumeWriting({ ...initial, boards: [{ ...board, created: board.created + 1 }] }, item),
  ).toBeUndefined()
  const restored = resumeWriting(initial, item, 99)!
  expect(restored.page).toBe('studio')
  expect(restored.data.boards?.[0]).toEqual({ ...live.boards[0], updated: 99 })
  expect(restored.data.flow).toBe(initial.flow)
  expect(restored.data.boards?.[0].items).toBe(board.items)
})
