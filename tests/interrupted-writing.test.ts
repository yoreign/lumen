import { it, expect, vi } from 'vitest'
import {
  changedWriting,
  describeChanges,
  resumeWriting,
  takeInterrupted,
} from '../src/storage/interrupted'
import { drafts, hold } from '../src/drafts'
import type { Library } from '../src/types'
import { seed } from '../src/seed'
import { toggleTrial } from '../src/studio/model'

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

it('recovers an explicit question clear without replacing a newer prompt or accepting blank prose', () => {
  const { saved } = fixture()
  for (const laterQuestion of [undefined, 'An older question?']) {
    const data = { ...saved, flow: { ...saved.flow!, laterQuestion } }
    const live = { ...data, flow: { ...data.flow, laterQuestion: '' } }
    const [item] = changedWriting(data, live)
    expect(describeChanges(item)).toEqual('Question for later\nQuestion cleared')
    expect(resumeWriting(data, item)?.data.flow).toEqual(live.flow)
    expect(resumeWriting(live, item)).toBeUndefined()
    const changed = { ...saved, flow: { ...data.flow, laterQuestion: 'Newer question?' } }
    expect(resumeWriting(changed, item)).toBeUndefined()
    expect(resumeWriting(data, { ...item, parts: [{ field: 'draft', text: '' }] })).toBeUndefined()
  }
})

it('keeps the answer when Back returns to the reading step before the answer commits', () => {
  const { saved } = fixture()
  const data = { ...saved, flow: { ...saved.flow!, step: 1, draft: '' } }
  const live = { ...data, flow: { ...data.flow, step: 0, draft: 'My attempt' } }
  const [item] = changedWriting(data, live)
  expect(describeChanges(item)).toContain('My attempt')
  expect(resumeWriting(data, item)).toBeUndefined()
  const reading = { ...data, flow: { ...data.flow, step: 0 } }
  expect(resumeWriting(reading, item)?.data.flow).toEqual(live.flow)
})

it('matches the board question as well as the record and its creation date', () => {
  const { saved } = fixture()
  const [board] = saved.boards!
  const renamed = { ...board, title: 'What causes the change?', draft: 'A different topic.' }
  const [item] = changedWriting(saved, { ...saved, boards: [renamed] })
  expect(item.boardTitle).toBe(renamed.title)
  expect(resumeWriting(saved, item)).toBeUndefined()
  const intended = { ...saved, boards: [{ ...board, title: renamed.title }] }
  expect(resumeWriting(intended, item)?.data.boards?.[0].draft).toBe(renamed.draft)
})

it('separates a concealed synthesis from the new trial and restores revealed attempts once', () => {
  const { saved } = fixture()
  const base = saved.boards![0]
  const draft = 'My synthesis before hiding sources.'
  const recall = 'From memory alone.'
  const hidden = { ...toggleTrial({ ...base, draft }), recall }
  const [trial, concealed] = changedWriting(saved, { ...saved, boards: [hidden] })
  expect(describeChanges(trial)).toContain(recall)
  expect(JSON.stringify(trial)).not.toContain(draft)
  expect(concealed.concealed).toBe(true)
  expect(describeChanges(concealed)).toContain(draft)
  expect(JSON.stringify(concealed)).not.toContain(recall)
  expect(resumeWriting(saved, concealed)).toBeUndefined()
  const old = { ...saved, boards: [{ ...base, draft }] }
  const revealed = toggleTrial(hidden)
  const [attempt] = changedWriting(old, { ...saved, boards: [revealed] })
  expect(describeChanges(attempt)).toEqual('First answer\n' + recall)
  expect(JSON.stringify(attempt)).not.toContain(draft)
  expect(resumeWriting(old, attempt)?.data.boards?.[0]).toMatchObject({
    first: recall,
    last: recall,
    draft,
  })
  const next = toggleTrial({ ...toggleTrial(revealed), recall: 'Another answer.' })
  const [latest] = changedWriting({ ...saved, boards: [revealed] }, { ...saved, boards: [next] })
  expect(describeChanges(latest)).toEqual('Latest answer from memory\nAnother answer.')
})

it('a recovery draft edited after a conflict keeps its custom question and tags', () => {
  const { saved, next } = fixture()
  const transport = 'lumen-interrupted-writing-v1'
  const storage = new Map([[transport, JSON.stringify(changedWriting(saved, next))]])
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  })
  try {
    const [item] = takeInterrupted(saved)
    const [copy] = drafts()
    if (copy.kind !== 'note') throw Error('Expected a recovered note')
    const edits = { question: 'Which part should I practise?', tags: ['Practice'] }
    hold({ ...copy, draft: { ...copy.draft, ...edits } })
    storage.set(transport, JSON.stringify([item]))
    const [second] = takeInterrupted(saved)
    expect(second.draftId).not.toBe(item.draftId)
    // If the resumed text did reach disk, only its unmodified copy can go.
    storage.set(transport, JSON.stringify([item, second]))
    expect(takeInterrupted(next)).toEqual([])
    expect(drafts()).toMatchObject([{ key: item.draftId, draft: { ...edits, tags: ['practice'] } }])
  } finally {
    vi.unstubAllGlobals()
  }
})
