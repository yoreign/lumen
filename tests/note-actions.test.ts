import { expect, test } from 'vitest'
import { start } from '../src/forecast/model'
import { indexNotes } from '../src/links'
import { createCard, gradeCard } from '../src/recall/scheduler'
import { blank } from '../src/seed'
import { addPin, newBoard, publish } from '../src/studio/model'
import type { Library, Note } from '../src/types'
import { deleteNote, restoreVersion } from '../src/versions'
import { linkPair, linkStatus, removalImpact } from '../src/zettel/retirement'

const note = (id: string, title: string, body = ''): Note => ({
  id,
  title,
  body,
  created: 1,
  updated: 1,
  links: [],
  tags: [],
})
function library(): Library {
  const a = {
    ...note('a', 'Colour'),
    source: { bookId: 'first', page: 2, quote: 'Spelling in Britain' },
  }
  const b = { ...note('b', 'Color'), source: { bookId: 'second', page: 4, quote: 'Spelling in the US' } }
  const both = {
    ...note('c', 'Glossary', '[[ Colour ]], [[COLOUR]], [[Color]]'),
    links: ['a'],
    descriptions: [{ to: 'a', label: 'includes', reason: 'An alternate spelling.' }],
  }
  const direct = { ...note('d', 'Printing'), links: ['a'] }
  const written = note('e', 'Painting', 'Use [[Colour]].')
  const { card, log } = gradeCard(
    createCard({ noteId: 'a', front: 'Which spelling is used in Britain?', back: 'Colour' }),
    3,
  )
  const board = addPin(
    addPin(newBoard('Where does the spelling vary?'), { noteId: 'a' }, 'support'),
    { noteId: 'b' },
    'challenge',
  )
  return {
    ...blank(),
    notes: [a, b, both, direct, written],
    cards: [card],
    logs: [log],
    boards: [board],
    forecast: start(
      undefined,
      { id: 'check', noteId: 'a', cue: 'Which spelling?', reference: 'Colour', prediction: 'likely' },
      100,
    ),
    flow: {
      noteId: 'b',
      link: 'a',
      rationale: 'Spelling variants',
      draft: 'Words change',
      started: 100,
      step: 3,
    },
  }
}

test('an impact preview counts a repeated, mixed and reciprocal link only once per referring note', () => {
  const d = library()
  const a = { ...d.notes[0], links: ['c'], descriptions: [{ to: 'c', label: 'appears in' }] }
  d.notes[0] = a
  d.boards![0].resultId = 'a'
  expect(removalImpact(d, a)).toEqual({
    related: 3,
    titles: 2,
    redirects: false,
    captions: 2,
    cards: 1,
    boards: 1,
    flow: false,
    second: true,
    check: true,
  })
  expect(removalImpact(d, d.notes[1])).toMatchObject({
    flow: true,
    second: false,
    check: false,
    boards: 1,
  })
  const legacy = { ...d, notes: [...d.notes, note('new', 'colour')] }
  expect(removalImpact(legacy, a)).toMatchObject({ related: 2, titles: 0 })
  expect(removalImpact(legacy, legacy.notes.at(-1)!)).toMatchObject({
    related: 2,
    titles: 2,
    redirects: true,
  })
})

test('a deliberate connection changes one note and is reversible independently of studies and grades', () => {
  const d = library()
  const linked = linkPair(d, 'a', 'b')
  expect(linked.notes[0]).toMatchObject({ ...d.notes[0], updated: expect.any(Number), links: ['b'] })
  expect(linked.notes[1]).toBe(d.notes[1])
  expect(indexNotes(linked.notes).incoming.get('b')).toContain(linked.notes[0])
  expect(linked.noteHistory).toHaveLength(1)
  for (const key of ['books', 'cards', 'logs', 'boards', 'flow', 'forecast', 'positions'] as const)
    expect(linked[key]).toBe(d[key])
  expect(linkPair(linked, 'a', 'b')).toBe(linked)
  expect(linkPair(linked, 'b', 'a')).toBe(linked)
  const reverted = restoreVersion(linked, linked.noteHistory![0])
  expect(reverted.note.links).toEqual([])
  expect(reverted.data.cards).toBe(d.cards)
})

test.each([true, false])(
  'counts the exact source note used by a passage board (outline %s)',
  (includeOutline) => {
    const source = { bookId: 'b', page: 1, start: 2, end: 7, quote: 'water' }
    const board = addPin(
      { ...newBoard('Which passage?'), draft: 'A precise match.' },
      { source },
      'support',
    )
    const { data, note: synthesis } = publish(blank(), board, { title: 'Field notes', includeOutline })
    const [original] = indexNotes(data.notes).outgoing.get(synthesis.id)!
    expect(removalImpact(data, original).boards).toBe(1)
    const second = { ...original, source: { ...source, start: 52, end: 57 } }
    const edited = { ...data, notes: data.notes.map((n) => (n === original ? second : n)) }
    expect(removalImpact(edited, second).boards).toBe(0)
    expect(removalImpact(edited, synthesis).boards).toBe(1)
  },
)

test('self, missing, ambiguous, inline and existing links never imply a new manual connection', () => {
  const d = library()
  for (const to of ['a', 'missing', 'c', 'd', 'e']) expect(linkPair(d, 'a', to)).toBe(d)
  expect(linkPair(d, 'e', 'a')).toBe(d)
  const deleted = deleteNote(d, 'a')
  expect(linkPair(deleted, 'a', 'b')).toBe(deleted)
  for (const title of ['COLOUR', ' COLOR ']) {
    const duplicate = { ...d, notes: [...d.notes, note('other', title)] }
    expect(linkStatus(duplicate.notes, 'a', 'b')).toBe('ambiguous')
    expect(linkPair(duplicate, 'a', 'b')).toBe(duplicate)
  }
})
