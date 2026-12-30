import { expect, it } from 'vitest'
import {
  appendSteps,
  cardsForNotes,
  isMember,
  mapCards,
  mapLimit,
  maxLevel,
  moveStep,
  newMap,
  removeStep,
} from '../src/maps/model'
import type { Flashcard } from '../src/recall/types'
import { blank, seed } from '../src/seed'
import { addPin, newBoard, publish } from '../src/studio/model'
import type { Note, Source, Structure } from '../src/types'
import { deleteNote, restoreVersion } from '../src/versions'

it('starts a neutral, ordered map and appends each ID once without changing evidence', () => {
  const board = newMap('  Lake ice ', 'train', ['ice', 'snow', 'ice'], '  Compare the two.  ')
  expect(board).toMatchObject({
    title: 'Lake ice',
    items: [],
    draft: '',
    structure: {
      kind: 'train',
      premise: 'Compare the two.',
      steps: [{ noteId: 'ice' }, { noteId: 'snow' }],
    },
  })
  const pinned = addPin(board, { noteId: 'water' }, 'challenge', 'Counterexample')
  expect(isMember(pinned, 'water')).toBe(false)
  expect(isMember(pinned, 'ice')).toBe(true)
  expect(appendSteps(pinned, ['ice', 'snow'])).toBe(pinned)
  const later = appendSteps(pinned, ['snow', 'water', 'water', 'cloud'])
  expect(later.structure).toEqual({
    ...board.structure,
    steps: [...board.structure!.steps, { noteId: 'water' }, { noteId: 'cloud' }],
  })
  expect(later.items).toBe(pinned.items)
  expect(isMember(pinned, 'water')).toBe(false)
})

it('upgrades an older board only on an accepted addition and never drops part of a batch', () => {
  const earlier = {
    ...addPin(newBoard('Why?'), { noteId: 'snow' }, 'support'),
    resultId: 'result',
    draft: 'Keep my draft.',
    publication: { material: 'material', response: 'response', includeOutline: true },
  }
  expect(isMember(earlier, 'snow')).toBe(false)
  expect(appendSteps(earlier, [])).toBe(earlier)
  const ids = Array.from({ length: 500 }, (_, i) => 'n' + i)
  expect(mapLimit).toBe(ids.length)
  expect(appendSteps(earlier, [...ids, 'extra'])).toBe(earlier)
  const upgraded = appendSteps(earlier, ['ice'])
  expect(upgraded).toEqual({ ...earlier, structure: { kind: 'hub', steps: [{ noteId: 'ice' }] } })
  expect(upgraded.publication).toBe(earlier.publication)
  const almost = appendSteps(earlier, ids.slice(1))
  expect(appendSteps(almost, ['n0', 'extra'])).toBe(almost)
  const full = appendSteps(almost, ['n1', 'n0', 'n0'])
  expect(full.structure?.steps).toHaveLength(500)
  expect(appendSteps(full, ['extra'])).toBe(full)
  expect(earlier).not.toHaveProperty('structure')
})

function outline(spec: string): Structure {
  return {
    kind: 'train',
    premise: 'What follows?',
    steps: spec.split(' ').map(([noteId, level]) => ({
      noteId,
      level: Number(level),
      reason: 'Why ' + noteId,
    })),
  }
}

const order = 'A0 B1 C2 D3 E1 F2 G1 H0 I1 J0'
it('moves a whole branch up or down among siblings without crossing a parent boundary', () => {
  const tree = outline(order)
  const swapped = outline('A0 E1 F2 B1 C2 D3 G1 H0 I1 J0')
  expect(moveStep(tree, 'B', 'ArrowDown')).toEqual(swapped)
  expect(moveStep(tree, 'E', 'ArrowUp')).toEqual(swapped)
  expect(moveStep(swapped, 'B', 'ArrowUp')).toEqual(tree)
  expect(moveStep(tree, 'A', 'ArrowDown')).toEqual(outline('H0 I1 A0 B1 C2 D3 E1 F2 G1 J0'))
  expect(moveStep(tree, 'B', 'ArrowUp')).toBe(tree)
  expect(moveStep(tree, 'G', 'ArrowDown')).toBe(tree)
  expect(moveStep(tree, 'J', 'ArrowDown')).toBe(tree)
  expect(moveStep(tree, 'absent', 'ArrowDown')).toBe(tree)
  expect(tree).toEqual(outline(order))
})

it('indents under the previous sibling and outdents after the remaining siblings', () => {
  const tree = outline(order)
  expect(moveStep(tree, 'E', 'ArrowRight')).toEqual(outline('A0 B1 C2 D3 E2 F3 G1 H0 I1 J0'))
  expect(moveStep(tree, 'B', 'ArrowLeft')).toEqual(outline('A0 E1 F2 G1 B0 C1 D2 H0 I1 J0'))
  expect(moveStep(tree, 'B', 'ArrowRight')).toBe(tree)
  expect(moveStep(tree, 'H', 'ArrowLeft')).toBe(tree)
  const deep = outline('A0 B0 C1 D2 E3 F4 G5')
  expect(moveStep(deep, 'B', 'ArrowRight')).toBe(deep)
  expect(moveStep(outline('A0 B0 C1 D2 E3 F4'), 'B', 'ArrowRight')).toEqual(outline('A0 B1 C2 D3 E4 F5'))
  expect(tree).toEqual(outline(order))
})

it('removes one step, promoting the whole subtree one level and keeping reasons intact', () => {
  const tree = outline(order)
  expect(removeStep(tree, 'B')).toEqual(outline('A0 C1 D2 E1 F2 G1 H0 I1 J0'))
  expect(removeStep(tree, 'A')).toEqual(outline('B0 C1 D2 E0 F1 G0 H0 I1 J0'))
  expect(removeStep(tree, 'D')).toEqual(outline('A0 B1 C2 E1 F2 G1 H0 I1 J0'))
  expect(removeStep(tree, 'missing')).toBe(tree)
  expect(tree).toEqual(outline(order))
})

// Reconstruct parents independently from the flat order and reject invalid depths.
function parents(structure: Structure) {
  const path: string[] = []
  const result = new Map<string, string | undefined>()
  for (const { noteId, level = 0 } of structure.steps) {
    if (level > 5 || level > path.length || result.has(noteId)) throw Error('Invalid outline')
    path.length = level
    result.set(noteId, path.at(-1))
    path.push(noteId)
  }
  return result
}

it('keeps every other parent intact across a deterministic mix of moves in a large hub', () => {
  expect(maxLevel).toBe(5)
  let state = 7364
  function random(limit: number) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * limit)
  }
  const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const
  const ids = Array.from({ length: 500 }, (_, i) => 'n' + i)
  let tree = newMap('A hub', 'hub', ids).structure!
  let depth = 0
  for (const step of tree.steps.slice(1)) step.level = depth = random(Math.min(5, depth + 1) + 1)
  for (let i = 0; i < 100; i++) {
    const selected = ids[random(ids.length)]
    const before = parents(tree)
    tree = moveStep(tree, selected, keys[random(keys.length)])
    const after = parents(tree)
    expect(after.size).toBe(ids.length)
    before.delete(selected)
    after.delete(selected)
    expect(after).toEqual(before)
  }
})

const text = { bookId: 'lake', page: 2, quote: 'Ice cover' }
const span = { ...text, start: 0, end: 11 }
const mark = { ...text, highlightId: 'winter' }
const note = (id: string, source?: Source): Note => ({
  id,
  title: text.quote,
  body: 'Less ice, more heating.',
  tags: ['ice'],
  links: [],
  source,
  created: 0,
  updated: 0,
})
const card = (id: string, source?: Source, noteId?: string): Flashcard => ({
  id,
  front: text.quote,
  back: text.quote,
  deck: 'Ice cover',
  created: 0,
  updated: 0,
  due: 0,
  source,
  noteId,
})

it('selects live note IDs and exact spans in library order, once per card and without scheduling', () => {
  const board = addPin(newMap('Ice', 'hub', ['a', 'gone']), { noteId: 'b' }, 'support')
  const cards = [
    card('repeated', { ...span, start: 40, end: 51 }),
    { ...card('both', span, 'a'), suspended: true },
    card('same name', undefined, 'b'),
    card('stale', undefined, 'gone'),
    card('same span', { ...span, quote: '  Ice\n cover ', fraction: 0.1 }),
    card('different end', { ...span, end: 9 }),
    card('partial', { ...text, start: 0 }),
    card('page', { ...text, quote: '', fraction: 0 }),
    card('wrong book', { ...span, bookId: 'sea' }),
    card('wrong page', { ...span, page: 4 }),
    card('changed words', { ...span, quote: 'ICE COVER' }),
    card('text only', text),
    card('direct', undefined, 'a'),
    card('same span with mark', { ...span, highlightId: 'now' }, 'other'),
  ]
  const data = { ...blank(), cards, notes: [note('a', span), note('b', span), note('other')] }
  const hits = mapCards(data, board)
  expect(hits.map((item) => item.id)).toEqual(['both', 'same span', 'direct', 'same span with mark'])
  expect(hits[0]).toBe(cards[1])
  expect(cardsForNotes(data, ['a', 'a'])).toEqual(hits)
  expect(isMember(board, 'gone')).toBe(true)
  expect(cardsForNotes(data, ['gone'])).toEqual([])
  expect(mapCards(data, newBoard('No map'))).toEqual([])
})

it('accepts a compatible legacy mark but rejects conflicting offsets, IDs or quotations', () => {
  const data = {
    ...blank(),
    notes: [note('a', { ...span, ...mark })],
    cards: [
      card('old mark', mark),
      card('selection', span),
      card('wrong ID', { ...span, highlightId: 'summer' }),
      card('other occurrence', { ...mark, start: 30, end: 41 }),
      card('wrong text', { ...mark, quote: 'Another passage' }),
      card('other page', { ...mark, page: 3 }),
      card('unmarked', text),
    ],
  }
  expect(cardsForNotes(data, ['a']).map((c) => c.id)).toEqual(['old mark', 'selection'])
  expect(cardsForNotes({ ...data, notes: [note('a', mark)] }, ['a'])).toEqual([
    data.cards[0],
    data.cards[3],
  ])
  const partial = { ...data, notes: [note('a', { ...mark, start: 30 })] }
  expect(cardsForNotes({ ...partial, cards: [card('bad', { ...mark, end: 11 })] }, ['a'])).toEqual([])
})

it('retains legacy sample cards by ID without widening the match to page or quote alone', () => {
  const { data } = seed()
  const first = data.notes[0]
  const page = { ...text, quote: '', fraction: 0.65 }
  const library = {
    ...data,
    notes: [...data.notes, note('position', page)],
    cards: [...data.cards, card('verbatim', first.source), card('same position', page)],
  }
  expect(cardsForNotes(library, [first.id, 'position'])).toEqual([data.cards[0]])
})

it('finds manual flashcard links and every exact source including a live page comment, once per idea', () => {
  const comment = { ...text, quote: '', entryId: 'entry' }
  const entry = { ...note('entry', comment), role: 'reference' as const }
  const first = { ...note('a', span), sources: [span, comment], cardIds: ['manual', 'both'] }
  const second = { ...note('b'), cardIds: ['both'] }
  const cards = [
    card('manual'),
    card('other page', { ...comment, page: 99 }),
    card('both', comment, 'b'),
    card('second source', comment),
    card('different entry', { ...comment, entryId: 'elsewhere' }),
    card('no entry', { ...comment, entryId: undefined }),
    card('first source', span),
  ]
  const library = { ...blank(), notes: [first, second, entry], cards }
  const visits: string[] = []
  const found = cardsForNotes(library, ['a', 'b'], undefined, (id, c) => visits.push(id + '/' + c.id))
  expect(found).toEqual([cards[0], cards[2], cards[3], cards[6]])
  expect(visits.sort()).toEqual(['a/both', 'a/first source', 'a/manual', 'a/second source', 'b/both'])
  expect(mapCards(library, newMap('Review', 'train', ['a', 'b']))).toEqual(found)
  expect(cardsForNotes({ ...library, notes: [first, second] }, ['a'])).toEqual([
    cards[0],
    cards[2],
    cards[6],
  ])
})

it('adds direct synthesis cards in library order without promoting the result, its citation or evidence to steps', () => {
  const resultSource = { ...span, page: 3 }
  const evidenceSource = { ...span, page: 4 }
  const pinned = addPin(newMap('Ice', 'hub', ['step']), { noteId: 'pin' }, 'support')
  const board = { ...addPin(pinned, { source: evidenceSource }, 'question'), resultId: 'result' }
  const cards = [
    card('summary', resultSource, 'result'),
    card('evidence', undefined, 'pin'),
    card('passage', span),
    card('result passage only', resultSource),
    card('both', span, 'result'),
    card('pinned passage', evidenceSource),
    card('mapped', undefined, 'step'),
  ]
  const notes = [note('result', resultSource), note('pin', evidenceSource), note('step', span)]
  const data = { ...blank(), notes, cards }
  expect(mapCards(data, board)).toEqual([cards[0], cards[2], cards[4], cards[6]])
  expect(isMember(board, 'result')).toBe(false)
  expect(board.structure!.steps).toHaveLength(1)
  expect(cardsForNotes(data, ['step'])).toEqual([cards[2], cards[4], cards[6]])
  expect(cardsForNotes(data, ['result'])).toEqual([cards[0], cards[3], cards[4]])
  expect(mapCards(data, appendSteps(board, ['result']))).toEqual([
    cards[0],
    cards[2],
    cards[3],
    cards[4],
    cards[6],
  ])
  expect(mapCards(data, { ...board, hidden: true })).toEqual([])
  expect(mapCards(data, { ...board, structure: undefined })).toEqual([])
})

it('follows the latest publication ID through deletion and restoration without falling back to an older card', () => {
  const board = newMap('Ice', 'train', ['step'])
  const first = publish(
    { ...blank(), notes: [note('step')] },
    { ...board, draft: 'Snow is bright.' },
    {
      title: 'Ice',
      question: 'What is bright?',
      includeOutline: false,
    },
  )
  const second = publish(
    first.data,
    { ...board, draft: 'Open water absorbs more sunlight.' },
    {
      title: 'Ice',
      question: 'What changes as the ice melts?',
      includeOutline: false,
    },
  )
  const latest = second.data.boards![0]
  const [old, current] = second.data.cards
  expect(old.noteId).toBe(first.note.id)
  expect(current.noteId).toBe(latest.resultId)
  expect(mapCards(second.data, latest)).toEqual([current])
  expect(mapCards({ ...second.data, cards: [old] }, latest)).toEqual([])
  expect(mapCards(second.data, appendSteps(latest, [first.note.id]))).toEqual([old, current])
  const deleted = deleteNote(second.data, second.note.id)
  expect(mapCards(deleted, latest)).toEqual([])
  expect(mapCards({ ...deleted, cards: second.data.cards }, latest)).toEqual([])
  const version = deleted.noteHistory![0]
  expect(mapCards(restoreVersion(deleted, version, true).data, latest)).toEqual([])
  expect(mapCards(restoreVersion(deleted, version).data, latest)).toEqual([current])
})

it('keeps a linked synthesis reachable on an empty map without changing membership', () => {
  const result = card('only card', undefined, 'result')
  const data = { ...blank(), notes: [note('result')], cards: [result] }
  const board = newMap('Ice', 'hub')
  expect(mapCards(data, board)).toEqual([])
  expect(mapCards(data, { ...board, resultId: 'missing' })).toEqual([])
  expect(mapCards(data, { ...board, resultId: 'result' })).toEqual([result])
  expect(board.structure!.steps).toEqual([])
})
