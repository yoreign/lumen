import { afterEach, expect, it, vi } from 'vitest'
import { drafts, hold, recoverDrafts } from '../src/drafts'
import { newMap } from '../src/maps/model'
import { keepThought, pairDraft, startPair } from '../src/maps/pair'
import { seed } from '../src/seed'
import { putBoard } from '../src/studio/boards'

afterEach(() => vi.unstubAllGlobals())

it('only clears the matching committed claim, map step and optional card on startup', () => {
  const storage = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  })
  const lib = seed().data
  const [a, b] = lib.notes
  const board = newMap('When to recall', 'train', [a.id, b.id])
  const original = putBoard(lib, board)
  const thought = { ...startPair(board.id, a, b), answer: 'Retrieval needs time.', makeCard: true }
  const { data, cardId } = keepThought(original, thought)
  const { id, created, title } = data.notes.at(-1)!
  const pending = pairDraft(thought, a, b)
  hold({ key: 'submitted', kind: 'note', ...pending, claim: { id, created, title, cardId } })
  hold({ key: 'independent', kind: 'note', ...pending })

  for (const other of [
    original,
    { ...data, boards: original.boards },
    { ...data, cards: original.cards },
    { ...data, cards: data.cards.map((c) => (c.id === cardId ? { ...c, back: 'Other' } : c)) },
    ...[
      { created: created + 1 },
      { title: 'Other' },
      { body: 'Other' },
      { links: [b.id, a.id] },
      { question: 'Other?' },
    ].map((patch) => ({
      ...data,
      notes: data.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    })),
  ]) {
    recoverDrafts(other)
    expect(drafts().map((d) => d.key)).toEqual(['independent', 'submitted'])
  }
  recoverDrafts(data)
  expect(drafts().map((d) => d.key)).toEqual(['independent'])
})
