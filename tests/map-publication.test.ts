import { expect, it } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import { indexNotes } from '../src/links'
import { appendSteps, moveStep, newMap } from '../src/maps/model'
import { gradeCard } from '../src/recall/scheduler'
import { blank } from '../src/seed'
import {
  addPin,
  getBoard,
  matchesPublication,
  newBoard,
  publicationState,
  publish,
  stepKey,
  unavailableNotes,
} from '../src/studio/model'
import type { Board, Library, Note, Structure } from '../src/types'
import { deleteNote, restoreVersion, saveNote } from '../src/versions'

const ice: Note = {
  id: 'ice',
  title: 'Ice cover',
  body: 'Reflects light.',
  tags: [],
  links: [],
  created: 1,
  updated: 1,
}
const snow = { ...ice, id: 'snow', title: 'Snow', body: 'Can hide the ice.' }
const clouds = { ...ice, id: 'clouds', title: 'Clouds', body: 'Block sunlight.' }
const water = { ...ice, id: 'water', title: 'Open water', body: 'Absorbs light.' }
const source = { bookId: 'lake', page: 1, quote: 'Ice cover', start: 0, end: 9 }
const library: Library = { ...blank(), notes: [ice, snow, clouds, water] }
const options = { title: 'Lake ice', question: 'What does ice do?', includeOutline: true }
const draft = 'Reflect sunlight.'

function train(): Board {
  const structure: Structure = {
    kind: 'train',
    premise: 'Compare the surfaces.',
    steps: [
      { noteId: ice.id, reason: 'Start here.' },
      { noteId: snow.id, level: 1, reason: 'Check the depth.\nRepeat the reading.' },
      { noteId: clouds.id, level: 2 },
      { noteId: water.id },
    ],
  }
  return addPin({ ...newBoard('Lake ice'), structure, draft }, { noteId: water.id }, 'challenge')
}

function targets(data: Library, note: Note) {
  return indexNotes(data.notes)
    .outgoing.get(note.id)
    ?.map((n) => n.id)
}

it('recognizes a pre-map publication stamp until a map is added to that board', () => {
  const note = { ...ice, id: 'result', title: 'Lake ice', body: draft, links: [ice.id] }
  const board = addPin(
    {
      ...newBoard('Lake ice'),
      resultId: note.id,
      draft,
      publication: { response: 'h-256pae-waqz8y', material: '24-pi2pfo-g1uhc4', includeOutline: false },
    },
    { noteId: ice.id },
    'support',
  )
  const data = { ...library, notes: [...library.notes, note], boards: [board] }
  expect(publicationState(data, board)).toEqual({ status: 'current' })
  expect(publish(data, board, { ...options, includeOutline: false }).data).toBe(data)
  const mapped = appendSteps(board, [ice.id])
  expect(matchesPublication(data, mapped)).toBe(false)
  expect(mapped.items).toBe(board.items)
  expect(publish(data, mapped, options).data.notes).toContain(note)
})

it.each([true, false])(
  'preserves authored order separately from evidence and keeps existing edits and grades (outline %s)',
  (includeOutline) => {
    const settings = { ...options, includeOutline }
    const board = train()
    const first = publish(library, board, settings)
    const saved = getBoard(first.data)!
    expect(targets(first.data, first.note)).toEqual(['ice', 'snow', 'clouds', 'water'])
    expect(first.data.cards[0].back).toBe(draft)
    if (includeOutline) {
      expect(first.note.links).toEqual([])
      expect(first.note.body).toBe(
        [
          draft,
          '### Train of thought',
          'Compare the surfaces.',
          [
            '1. [[Ice cover]] — Start here.',
            '   - [[Snow]] — Check the depth.',
            '     Repeat the reading.',
            '     - [[Clouds]]',
            '2. [[Open water]]',
          ].join('\n'),
          '### Complicates',
          '- [[Open water]]',
        ].join('\n\n'),
      )
    } else {
      expect(first.note.links).toEqual(['ice', 'snow', 'clouds', 'water'])
      expect(first.note.body).toBe(draft)
    }
    const { card, log } = gradeCard(first.data.cards[0], 3)
    const direct = { ...first.note, body: first.note.body + '\n\nEdited independently.' }
    const edited = saveNote({ ...first.data, cards: [card], logs: [log] }, first.note, direct)
    expect(matchesPublication(edited, saved)).toBe(true)
    expect(publish(edited, saved, settings).data).toBe(edited)
    const ordered = moveStep(saved.structure!, ice.id, 'ArrowDown')
    const revised = publish(edited, { ...saved, structure: ordered }, settings)
    expect(revised.data.notes).toContain(direct)
    expect(revised.note.id).not.toBe(direct.id)
    expect(targets(revised.data, revised.note)).toEqual(['water', 'ice', 'snow', 'clouds'])
    expect(revised.data.cards).toBe(edited.cards)
    expect(revised.data.logs).toBe(edited.logs)
    expect(revised.data.cards[0].noteId).toBe(direct.id)
    expect(matchesPublication(revised.data, getBoard(revised.data)!)).toBe(true)
  },
)

it('tracks map kind, premise, order, reasons, nesting and live note material even without an outline', () => {
  const first = publish(library, train(), { ...options, includeOutline: false })
  const board = getBoard(first.data)!
  const map = board.structure!
  const [head, ...rest] = map.steps
  const changes: Structure[] = [
    { ...map, kind: 'hub' },
    { ...map, premise: 'Change one variable.' },
    { ...map, steps: map.steps.slice(0, -1) },
    { ...map, steps: [{ ...head, reason: 'Try another reason.' }, ...rest] },
    moveStep(map, snow.id, 'ArrowLeft'),
    moveStep(map, water.id, 'ArrowUp'),
  ]
  for (const structure of changes)
    expect(publicationState(first.data, { ...board, structure }).status).toBe('changed')
  for (const change of [{ title: 'Surface ice' }, { body: 'New observation.' }, { source }]) {
    const edited = saveNote(first.data, ice, { ...ice, ...change })
    expect(publicationState(edited, board).status).toBe('changed')
  }
  const defaults = { ...map, steps: [{ ...head, level: 0 }, ...rest] }
  expect(matchesPublication(first.data, { ...board, structure: defaults })).toBe(true)
  expect(matchesPublication(saveNote(first.data, ice, { ...ice, updated: 1234 }), board)).toBe(true)
})

it.each([true, false])(
  'checks each exact member once even if pinned, and repairs only on request (outline %s)',
  (includeOutline) => {
    const board = train()
    const settings = { ...options, includeOutline }
    const first = publish(library, board, settings)
    const saved = getBoard(first.data)!
    const direct = { ...first.note, links: [snow.id, clouds.id], body: 'My edits.' }
    const edited = saveNote(first.data, first.note, direct)
    expect(publicationState(edited, saved)).toEqual({
      status: 'broken',
      noteGaps: new Set([stepKey(ice.id), saved.items[0].id]),
      passageGaps: new Set(),
      unavailableSteps: new Set(),
    })
    expect(publish(edited, saved, settings).data).toBe(edited)
    const repair = { ...settings, repairOf: direct.id }
    const fixed = publish(edited, saved, repair)
    expect(fixed.data.notes).toContain(direct)
    expect(fixed.data.cards).toBe(edited.cards)
    expect(targets(fixed.data, fixed.note)).toEqual(['ice', 'snow', 'clouds', 'water'])
    expect(publish(fixed.data, saved, repair).data).toBe(fixed.data)
  },
)

it('keeps ambiguous member titles and literal map commentary from linking to a different note', () => {
  const other = { ...ice, id: 'another', title: 'ICE COVER' }
  const board = {
    ...newMap('Surfaces', 'hub', [ice.id], 'Check [[Snow]] later.'),
    draft,
  }
  board.structure!.steps[0].reason = 'Compare [[Open water]].'
  const first = publish(library, board, options)
  expect(first.note.body).toContain('- [[Ice cover]] — Compare')
  expect(targets(first.data, first.note)).toEqual([ice.id])
  const wrong = saveNote(first.data, undefined, other)
  const saved = getBoard(wrong)!
  expect(targets(wrong, first.note)).toEqual([other.id])
  expect(publicationState(wrong, saved).status).toBe('broken')
  const fixed = publish(wrong, saved, { ...options, repairOf: first.note.id })
  expect(fixed.note.body).toContain('### Topic hub')
  expect(fixed.note.body).toContain('- Ice cover — Compare')
  expect(fixed.note.body).not.toContain('[[')
  expect(fixed.note.links).toEqual([ice.id])
  expect(targets(fixed.data, fixed.note)).toEqual([ice.id])
  expect(matchesPublication(fixed.data, getBoard(fixed.data)!)).toBe(true)
})

it('reports missing steps across backup and restore, promoting children only in the published copy', async () => {
  const board = { ...newMap('Surfaces', 'hub', ['ice', 'snow', 'clouds', 'water']), draft }
  const structure = board.structure!
  structure.steps[2].level = 1
  structure.steps[3].level = 2
  const first = publish(library, board, options)
  const saved = getBoard(first.data)!
  const deleted = deleteNote(first.data, snow.id)
  expect(publicationState(deleted, saved)).toEqual({
    status: 'changed',
    unavailableSteps: new Set([snow.id]),
  })
  expect(unavailableNotes(saved.items, deleted.notes, structure)).toEqual(new Set([stepKey(snow.id)]))
  const pinned = addPin(saved, { noteId: snow.id }, 'support')
  expect(unavailableNotes(pinned.items, deleted.notes, structure)).toEqual(new Set([pinned.items[0].id]))
  const reused = saveNote(deleted, undefined, { ...snow, id: 'replacement' })
  const skipped = publish(reused, saved, options)
  expect(skipped.note.body).toContain('- [[Ice cover]]\n- [[Clouds]]\n  - [[Open water]]')
  expect(targets(skipped.data, skipped.note)).toEqual(['ice', 'clouds', 'water'])
  const file = await exportBackup(skipped.data, async () => {
    throw Error('No files expected')
  })
  const roundTrip = (await parseBackup(file)).data
  const recovered = getBoard(roundTrip)!
  expect(recovered.structure).toEqual(structure)
  expect(publicationState(roundTrip, recovered)).toEqual({
    status: 'current',
    unavailableSteps: new Set([snow.id]),
  })
  expect(publish(roundTrip, recovered, options).data).toBe(roundTrip)
  const restored = restoreVersion(roundTrip, roundTrip.noteHistory![0]).data
  expect(publicationState(restored, recovered)).toEqual({
    status: 'changed',
    unavailableSteps: new Set(),
  })
  const fresh = publish(restored, recovered, options)
  expect(fresh.note.body).toContain('- [[Snow (restored)]]\n  - [[Clouds]]\n    - [[Open water]]')
  expect(targets(fresh.data, fresh.note)).toEqual(['ice', 'snow', 'clouds', 'water'])
  expect(matchesPublication(fresh.data, getBoard(fresh.data)!)).toBe(true)
})

it('prefers an exact reference to a claim and files newly published sources outside the inbox', () => {
  const claim = { ...ice, source }
  const ref = { ...snow, source, role: 'reference' as const }
  const second = { ...source, start: 45, end: 54 }
  const wrong = { ...clouds, source: { ...source, start: 25, end: 34 }, role: 'reference' as const }
  const data = { ...blank(), notes: [claim, wrong, ref] }
  const board = addPin({ ...newBoard('Evidence'), draft }, { source }, 'support')
  const next = addPin(board, { source: second }, 'challenge', 'Look again.')
  const result = publish(data, next, options)
  const added = result.data.notes.at(-2)!
  expect(added).toMatchObject({ source: second, body: 'Look again.', role: 'reference', filed: true })
  expect(targets(result.data, result.note)).toEqual([ref.id, added.id])
  expect(result.data.notes).toContain(ref)
  expect(matchesPublication(result.data, getBoard(result.data)!)).toBe(true)
})
