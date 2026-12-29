import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { detachDrafts, drafts, hold, reopenDraft } from '../src/drafts'
import { mapLimit, maxLevel, planContinuation, type Placement } from '../src/maps/model'
import type { Board, Library, Note } from '../src/types'

const anchor: Note = {
  id: 'B',
  title: 'A delayed response',
  body: 'The water stays cold.',
  links: [],
  tags: [],
  created: 1,
  updated: 1,
}
function board(spec = 'A0 B1 C2 D3 E2 F1 G0'): Board {
  return {
    id: 'map',
    title: 'Delays',
    created: 1,
    updated: 1,
    draft: 'My synthesis',
    items: [{ id: 'pin', noteId: 'X', lane: 'question', title: 'An independent pin' }],
    structure: {
      kind: 'train',
      premise: 'When does the heat arrive?',
      steps: spec.split(' ').map(([noteId, level]) => ({
        noteId,
        level: Number(level),
        reason: 'Why ' + noteId,
      })),
    },
  }
}
function library(map = board()): Library {
  return {
    books: [],
    cards: [],
    notes: [anchor],
    boards: [map],
    highlights: [],
    positions: {},
    logs: [],
  }
}
const follow: Placement = { mode: 'follow', reason: '' }
const branch: Placement = { mode: 'branch', reason: '  The first result is still on its way.  ' }
const outline = (map: Board) => map.structure!.steps.map((s) => s.noteId + (s.level ?? 0)).join(' ')

it('places a sibling or a final child after the whole subtree without changing existing material', () => {
  const original = board()
  const plan = planContinuation(library(original), original.id, 'B')
  const sibling = plan.insert!('new', follow)!
  const child = plan.insert!('new', branch)!
  expect(outline(sibling)).toBe('A0 B1 C2 D3 E2 new1 F1 G0')
  expect(outline(child)).toBe('A0 B1 C2 D3 E2 new2 F1 G0')
  expect(sibling.structure!.steps[5]).toEqual({ noteId: 'new', level: 1 })
  expect(child.structure!.steps[5]).toEqual({ noteId: 'new', level: 2, reason: branch.reason.trim() })
  for (const next of [sibling, child]) {
    expect(next.structure!.steps.filter((s) => s.noteId !== 'new')).toEqual(original.structure!.steps)
    expect(next.items).toBe(original.items)
    expect(next.draft).toBe(original.draft)
    expect(next.structure!.premise).toBe(original.structure!.premise)
  }
  expect(original).toEqual(board())
})

it('protects maximum depth, map capacity, unique IDs and the portable reason limit', () => {
  const deep = board('A0 C1 D2 E3 F4 B5')
  const plan = planContinuation(library(deep), deep.id, 'B')
  expect(plan.canBranch).toBe(false)
  expect(plan.insert!('new', branch)).toBeUndefined()
  expect(plan.insert!('new', follow)!.structure!.steps.at(-1)?.level).toBe(maxLevel)
  expect(plan.insert!('A', follow)).toBeUndefined()
  expect(plan.insert!('new', { ...follow, reason: 'x'.repeat(2001) })).toBeUndefined()
  const full = board('B0')
  const steps = full.structure!.steps
  for (let i = 1; i < mapLimit - 1; i++) steps.push({ noteId: String(i) })
  const last = planContinuation(library(full), full.id, 'B').insert!('last', branch)!
  expect(last.structure!.steps).toHaveLength(mapLimit)
  expect(planContinuation(library(last), full.id, 'B').insert).toBeUndefined()
})

it('does not append to another board, read hidden steps or revive a missing note', () => {
  const hidden = {
    ...board(),
    hidden: true,
    get structure(): never {
      throw Error('Hidden outline read')
    },
  }
  const invalid = [
    planContinuation(library(), undefined, 'B'),
    planContinuation(library(), 'removed', 'B'),
    planContinuation(library(hidden), 'map', 'B'),
    planContinuation(library(board('A0')), 'map', 'B'),
    planContinuation({ ...library(), notes: [] }, 'map', 'B'),
  ]
  for (const plan of invalid) {
    expect(plan.problem).toBeTruthy()
    expect(plan.insert).toBeUndefined()
    expect(plan.anchor).toBeUndefined()
  }
})

beforeEach(() => {
  const storage = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
})
afterEach(() => vi.unstubAllGlobals())

const key = 'continuation'
const intent = { mapId: 'map', continueFrom: 'B', placement: branch }
const draft = {
  title: 'Stop adjusting',
  body: 'Wait for the first change.',
  links: ['B'],
  role: 'main' as const,
}
function resume(data = library()) {
  const opened = reopenDraft({ kind: 'note', resume: key, draft: {} }, data)
  if (opened.kind !== 'note') throw Error('Expected a note')
  return opened
}

it('resumes after a reorder using the anchor ID, independent of an edited link', () => {
  hold({ key, kind: 'note', ...intent, draft: { ...draft, links: [] } })
  const data = library(board('A0 C1 B0 D1 E0'))
  const reopened = resume(data)
  expect(reopened).toMatchObject({ ...intent, draft: { ...draft, links: [] } })
  const plan = planContinuation(data, reopened.mapId, reopened.continueFrom!)
  expect(outline(plan.insert!('new', reopened.placement!)!)).toBe('A0 C1 B0 D1 new1 E0')
  const lost = resume({ ...data, boards: [] })
  expect(lost).toMatchObject({ ...intent, draft: { ...draft, links: [] } })
  expect(planContinuation(data, lost.mapId, 'removed').insert).toBeUndefined()
})

it('keeps the reason as editable text after library replacement and leaves plain map drafts alone', () => {
  hold({ key, kind: 'note', mapId: 'map', draft })
  expect(resume().mapId).toBe('map')
  expect(resume().continueFrom).toBeUndefined()
  expect(resume({ ...library(), boards: [] }).mapId).toBeUndefined()
  hold({ key, kind: 'note', ...intent, draft })
  expect(resume().draft.links).toEqual(['B'])
  detachDrafts()
  expect(drafts()).toEqual([
    {
      key: expect.any(String),
      kind: 'note',
      draft: { role: 'main', title: draft.title, body: draft.body + '\n\n' + branch.reason },
    },
  ])
})
