import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { detachChangedEdits, discard, drafts, finishDraft, hold, reopenDraft } from '../src/drafts'
import { seed } from '../src/seed'
import type { Status, Store } from '../src/store'

let storage = ''
beforeEach(() => {
  storage = ''
  vi.stubGlobal('sessionStorage', {
    getItem: () => storage || null,
    setItem: (_: string, value: string) => {
      storage = value
    },
  })
})
afterEach(() => vi.unstubAllGlobals())

function pending() {
  let state: Status = 'saving'
  const observers = new Set<() => void>()
  const store = {
    snapshot: () => ({ status: state }),
    subscribe: (fn: () => void) => {
      observers.add(fn)
      return () => observers.delete(fn)
    },
  } as unknown as Store
  return {
    store,
    status(value: Status) {
      state = value
      observers.forEach((fn) => fn())
    },
  }
}
const old = seed().data
const original = old.notes[0]
const key = 'note-' + original.id
const a = { ...original, body: 'First version.' }
const b = { ...a, body: 'Second version.' }
const first = { ...old, notes: [a, ...old.notes.slice(1)] }
const second = { ...old, notes: [b, ...old.notes.slice(1)] }
const submit = () => hold({ key, kind: 'note', draft: a }, original)

it('keeps a pending draft through unrelated editing but hides the submitted version from the editor', () => {
  const task = pending(),
    notify = vi.fn()
  submit()
  finishDraft(task.store, key, notify)
  expect(detachChangedEdits(first)).toBe(false)
  expect(drafts()).toHaveLength(0)
  expect(reopenDraft({ kind: 'note', draft: a }, first)).toEqual({ kind: 'note', draft: a })
  hold({ key: 'other', kind: 'note', draft: { title: 'Another thought' } })
  discard('other')
  discard(key)
  expect(storage).toContain(a.body)
  task.status('saved')
  expect(storage).toBe('[]')
  expect(notify).toHaveBeenCalledOnce()
})

it('preserves a later unfinished edit to the same key through a failed write and retry', () => {
  const task = pending(),
    notify = vi.fn()
  submit()
  finishDraft(task.store, key, notify)
  task.status('failed')
  hold({ key, kind: 'note', draft: b }, a)
  expect(drafts()[0].draft).toMatchObject({ body: b.body })
  task.status('saving')
  task.status('saved')
  expect(notify).not.toHaveBeenCalled()
  expect(detachChangedEdits(first)).toBe(false)
  expect(reopenDraft({ kind: 'note', draft: a }, first)).toMatchObject({
    resume: key,
    draft: { id: original.id, body: b.body },
  })
})

it('only clears the most recent submission after two saves to the same key', () => {
  const task = pending(),
    one = vi.fn(),
    two = vi.fn()
  submit()
  finishDraft(task.store, key, one)
  hold({ key, kind: 'note', draft: b }, a)
  finishDraft(task.store, key, two)
  expect(detachChangedEdits(second)).toBe(false)
  task.status('saved')
  expect(one).not.toHaveBeenCalled()
  expect(two).toHaveBeenCalledOnce()
  expect(storage).toBe('[]')
})

it('restores the last submitted value when a later edit is cancelled before a retry', () => {
  const task = pending()
  const notify = vi.fn()
  submit()
  finishDraft(task.store, key, notify)
  task.status('failed')
  hold({ key, kind: 'note', draft: b }, a)
  discard(key)
  expect(storage).toContain(a.body)
  expect(storage).not.toContain(b.body)
  expect(drafts()).toHaveLength(0)
  task.status('saving')
  task.status('saved')
  expect(notify).toHaveBeenCalledOnce()
  expect(storage).toBe('[]')
})

it('preserves a conflicting submission for recovery, detached from another tab’s newer note', () => {
  const task = pending(),
    notify = vi.fn()
  submit()
  finishDraft(task.store, key, notify)
  task.status('conflict')
  expect(notify).not.toHaveBeenCalled()
  expect(drafts()).toHaveLength(1)
  expect(detachChangedEdits(second)).toBe(true)
  expect(drafts()[0].draft).toMatchObject({ body: a.body, title: original.title + ' (local draft)' })
  expect(drafts()[0].draft.id).toBeUndefined()
})
