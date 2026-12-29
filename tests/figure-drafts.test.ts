import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  detachChangedEdits,
  detachDrafts,
  discard,
  draftFigure,
  drafts,
  finishDraft,
  hold,
  protectDraftFigures,
  reopenDraft,
  transientOnly,
} from '../src/drafts'
import { createCard } from '../src/recall/scheduler'
import { blank } from '../src/seed'
import type { Status, Store } from '../src/store'

const key = 'card-current'
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='
const url = 'data:image/png;base64,' + png
const image = new Blob([Buffer.from(png, 'base64')], { type: 'image/png' })
const original = createCard({
  id: 'current',
  front: 'Old prompt',
  back: 'Old answer',
  noteId: 'before',
  source: { bookId: 'old', page: 2, quote: 'Old page' },
  flagged: true,
  figure: { id: 'fig-existing', width: 1, height: 1, masks: [] },
})
const figure = {
  ...original.figure!,
  masks: [{ x: 0.1, y: 0.15, w: 0.3, h: 0.2 }],
  cue: 'A single color',
  description: 'A red pixel',
}
const edit = { ...original, front: 'Local prompt', back: 'Local answer', figure }
const changed = { ...blank(), cards: [{ ...original, front: 'Other tab' }] }
const read = vi.fn(async (_: string) => image)
const storage = new Map<string, string>()
const savedImages = () => [...storage.values()].filter((v) => v.startsWith('data:image/'))
let quota = false
let copies = 0

beforeEach(() => {
  storage.clear()
  read.mockClear()
  quota = false
  copies = 0
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem(k: string, value: string) {
      if (value.startsWith('data:image/')) {
        if (quota) throw new DOMException('Too large', 'QuotaExceededError')
        copies++
      }
      storage.set(k, value)
    },
    removeItem: (k: string) => storage.delete(k),
  })
  vi.stubGlobal(
    'FileReader',
    class {
      result = ''
      onload?: () => void
      async readAsDataURL(b: Blob) {
        this.result =
          'data:' + b.type + ';base64,' + Buffer.from(await b.arrayBuffer()).toString('base64')
        this.onload?.()
      }
    },
  )
})
afterEach(() => {
  for (const item of drafts()) discard(item.key)
  vi.unstubAllGlobals()
})

function resume() {
  const request = reopenDraft({ kind: 'card', resume: drafts()[0].key, draft: {} }, changed)
  if (request.kind !== 'card') throw Error('Expected a card')
  return request.draft
}

it('copies the original bytes only once and keeps them out of repeated text and mask writes', async () => {
  hold({ key, kind: 'card', draft: edit }, original, read)
  expect(await draftFigure(key)).toBe(url)
  for (let i = 0; i < 5; i++)
    hold({ key, kind: 'card', draft: { ...resume(), back: 'Revised ' + i } }, original, read)
  expect(read).toHaveBeenCalledExactlyOnceWith(figure.id)
  expect(savedImages()).toEqual([url])
  expect(storage.get('lumen-tab-drafts-v1')).not.toContain('data:image')
  expect(copies).toBe(1)
  expect(await protectDraftFigures(read)).toBe(true)
  // A failed restore would leave the edit attached to its original card.
  expect(resume()).toMatchObject({ id: original.id, imageData: url, figure })
  detachDrafts()
  const saved = resume()
  expect(saved).toMatchObject({ front: edit.front, back: 'Revised 4', imageData: url })
  expect(saved.figure?.id).toMatch(/^fig-/)
  expect(saved.figure?.id).not.toBe(figure.id)
  expect(saved.figure).toEqual({ ...figure, id: saved.figure!.id })
  for (const property of ['id', 'noteId', 'source', 'flagged', 'due', 'schedule'])
    expect(saved[property as keyof typeof saved]).toBeUndefined()
  discard(drafts()[0].key)
  expect(savedImages()).toEqual([])
})

it('finishes an in-flight snapshot after another tab changes the card without looking up a reused ID', async () => {
  let resolve!: (blob: Blob) => void
  const originalRead = new Promise<Blob>((r) => (resolve = r))
  hold({ key, kind: 'card', draft: edit }, original, () => originalRead)
  expect(detachChangedEdits({ ...blank(), cards: [{ ...original, flagged: false }] })).toBe(false)
  expect(detachChangedEdits(changed)).toBe(true)
  const ready = protectDraftFigures(read)
  resolve(image)
  expect(await ready).toBe(true)
  expect(read).not.toHaveBeenCalled()
  expect(resume()).toMatchObject({ imageData: url, figure: { masks: figure.masks, cue: figure.cue } })
  expect(resume().id).toBeUndefined()
})

it('blocks replacement on tab quota, keeps an in-memory copy, then retries without reading the library again', async () => {
  quota = true
  hold({ key, kind: 'card', draft: edit }, original)
  expect(await protectDraftFigures(read)).toBe(false)
  expect(transientOnly()).toBe(true)
  expect(resume()).toMatchObject({ id: original.id, figure, imageData: url })
  quota = false
  expect(await protectDraftFigures(read)).toBe(true)
  expect(read).toHaveBeenCalledTimes(1)
  expect(transientOnly()).toBe(false)
  expect(savedImages()).toEqual([url])
})

it('keeps all edited fields after a missing image and never guesses which replaced file to read', async () => {
  hold({ key, kind: 'card', draft: edit }, original, async () => {
    throw Error('Missing')
  })
  expect(await protectDraftFigures(read)).toBe(false)
  expect(detachChangedEdits(blank())).toBe(true)
  expect(await protectDraftFigures(read)).toBe(false)
  expect(read).not.toHaveBeenCalled()
  const draft = resume()
  expect(draft.imageData).toBeUndefined()
  expect(draft.figure).toEqual({ ...figure, id: draft.figure!.id })
  expect(draft.front).toBe(edit.front)
  expect(draft.back).toBe(edit.back)
  hold({ key: drafts()[0].key, kind: 'card', draft: { ...draft, figure: undefined } })
  expect(await protectDraftFigures(read)).toBe(true)
})

it('does not trust a figure with the wrong dimensions or a missing tab copy', async () => {
  const mismatch = { ...edit, figure: { ...figure, height: 2 } }
  hold({ key, kind: 'card', draft: mismatch }, original, read)
  expect(await protectDraftFigures(read)).toBe(false)
  expect(savedImages()).toEqual([])
  discard(key)
  hold({ key, kind: 'card', draft: edit }, original, read)
  await draftFigure(key)
  const token = 'lumen-tab-figure-v1-' + drafts()[0].imageKey
  storage.set(token, 'https://example.invalid/diagram.png')
  expect(await protectDraftFigures(read)).toBe(false)
  expect(resume().imageData).toBeUndefined()
  expect(read).toHaveBeenCalledTimes(2)
})

it('ignores stale image reads when a user has replaced the attachment or cancelled', async () => {
  for (const cancel of [true, false]) {
    let resolve!: (blob: Blob) => void
    const originalRead = new Promise<Blob>((r) => (resolve = r))
    hold({ key, kind: 'card', draft: edit }, original, () => originalRead)
    const pending = draftFigure(key)
    if (cancel) discard(key)
    else
      hold(
        { key, kind: 'card', draft: { ...edit, figure: { ...figure, id: 'fig-new' }, imageData: url } },
        original,
      )
    resolve(image)
    expect(await pending).toBeUndefined()
    expect(savedImages()).toEqual([])
    if (!cancel) {
      detachDrafts()
      expect(resume().imageData).toBe(url)
    }
  }
})

it('keeps a submitted snapshot during a failed write and frees it on successful retry', async () => {
  let status: Status = 'saving'
  const observers = new Set<() => void>()
  const store = {
    snapshot: () => ({ status }),
    subscribe: (fn: () => void) => {
      observers.add(fn)
      return () => observers.delete(fn)
    },
  } as unknown as Store
  hold({ key, kind: 'card', draft: edit }, original, read)
  await draftFigure(key)
  const notify = vi.fn()
  finishDraft(store, key, notify)
  status = 'failed'
  observers.forEach((fn) => fn())
  expect(savedImages()).toEqual([url])
  hold({ key, kind: 'card', draft: { ...edit, figure: undefined } }, original)
  discard(key)
  expect(savedImages()).toEqual([url])
  expect(drafts()).toHaveLength(0)
  status = 'saved'
  observers.forEach((fn) => fn())
  expect(notify).toHaveBeenCalledOnce()
  expect(savedImages()).toEqual([])
})
