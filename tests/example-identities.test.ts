import { expect, it, vi } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import { start } from '../src/forecast/model'
import { canIllustrate } from '../src/maps/example'
import { gradeCard } from '../src/recall/fsrs'
import {
  blank,
  exampleWarning,
  hasExamples,
  inspectExamples,
  seed,
  starterOnly,
  toggleExamples,
} from '../src/seed'
import { sameGuideFile } from '../src/seedContent'
import type { Library } from '../src/types'

function sessions(noteId: string): Pick<Library, 'flow' | 'forecast'> {
  return {
    flow: { noteId, step: 1, draft: 'My independent response', started: 1234 },
    forecast: start(
      undefined,
      {
        id: 'check',
        noteId,
        cue: 'Why?',
        reference: 'A reason',
        prediction: 'unsure',
      },
      1234,
    ),
  }
}

function personal(): Library {
  const { data } = seed()
  const book = { ...data.books[0], id: 'guide-personal' }
  const source = { ...data.notes[0].source!, bookId: book.id }
  const note = {
    ...data.notes[0],
    id: 'idea-personal',
    source,
    links: ['idea-99'],
    descriptions: [{ to: 'idea-99', label: 'depends on', reason: 'A reason to retain' }],
  }
  const related = { ...data.notes[1], id: 'idea-99', source }
  const graded = gradeCard({ ...data.cards[0], id: 'sample-personal', source, noteId: note.id }, 3)
  return {
    ...blank(),
    books: [book],
    highlights: [{ ...source, id: 'personal-mark', color: 'yellow' }],
    notes: [note, related],
    noteHistory: [{ id: 'old', kind: 'edit', note, at: 1234 }],
    cards: [graded.card],
    logs: [graded.log],
    boards: [{ ...data.boards[0], id: 'sample-personal', items: [], draft: 'Evidence' }],
    positions: { [note.id]: { x: 9, y: 11 } },
    ...sessions(note.id),
  }
}

it('keeps archived IDs with starter-like prefixes through add, backup, restore and removal', async () => {
  const data = personal()
  const file = seed().files['guide-0']
  const archived = await exportBackup(data, async () => file)
  const { data: original, files } = await parseBackup(archived)
  expect(starterOnly(original)).toBe(false)
  expect(hasExamples(original)).toBe(false)
  expect(exampleWarning(original)).toMatch(/^Add /)
  const next = toggleExamples(original)
  expect(hasExamples(next.data)).toBe(true)
  expect(starterOnly(next.data)).toBe(false)
  expect(next.files['guide-personal']).toBeUndefined()
  expect(exampleWarning(next.data)).not.toMatch(/one-day check|Flow session/)
  const updated = await exportBackup(next.data, async (id) => files[id] ?? next.files[id])
  const restored = (await parseBackup(updated)).data
  expect(toggleExamples(restored).data).toEqual(original)
})

it('distinguishes an exact-ID collision from a starter and redirects fresh links and files', async () => {
  const { data, files } = seed()
  const note = { ...data.notes[0], body: 'My own hypothesis' }
  const board = { ...data.boards[0], draft: 'My original text' }
  const card = gradeCard({ ...data.cards[0], deck: 'My deck' }, 3)
  const original: Library = {
    ...blank(),
    books: [{ ...data.books[0], author: 'Personal publisher' }],
    notes: [note, { ...note, id: 'lumen-example-1-idea-0', title: note.title + ' (example)' }],
    cards: [card.card],
    boards: [board],
    logs: [card.log],
    ...sessions(note.id),
  }
  expect(hasExamples(original)).toBe(false)
  expect(starterOnly(original)).toBe(false)
  const next = toggleExamples(original)
  const guide = next.data.books[1]
  const fresh = next.data.notes[2]
  expect(next.files['guide-0']).toBeUndefined()
  expect(next.files[guide.id]).toBeInstanceOf(Blob)
  expect(fresh.id).not.toBe(note.id)
  expect(fresh.title).toBe(note.title + ' (example) (example)')
  expect(fresh.source?.bookId).toBe(guide.id)
  expect(next.data.notes[3].links).toContain(fresh.id)
  expect(next.data.cards[1]).toMatchObject({ noteId: fresh.id, source: { bookId: guide.id } })
  expect(next.data.boards![1].items[0].noteId).toBe(fresh.id)
  expect(canIllustrate(next.data)).toBe(false)
  expect(exampleWarning(next.data)).not.toMatch(/one-day check|Flow session/)
  const backup = await exportBackup(next.data, async (id) => next.files[id] ?? files[id])
  const restored = (await parseBackup(backup)).data
  const retained = toggleExamples(restored).data
  expect(retained).toEqual(original)
  expect(hasExamples(retained)).toBe(false)
})

it('preserves annotations, reading organization, personal versions, card edits and study responses', () => {
  const { data } = seed()
  data.books[0].bookmarks = [{ page: 3, fraction: 0.27, label: 'Return here' }]
  data.books[1].shelves = ['Current work']
  data.highlights = [{ ...data.notes[10].source!, id: 'mark', color: 'yellow' }]
  data.notes[0].question = 'My question'
  data.notes[1].pinned = true
  data.notes[2].role = 'fleeting'
  data.notes[3].body += ' Edit.'
  data.notes[4].links = ['idea-5']
  data.notes[5].descriptions![0].reason = 'My own explanation'
  data.noteHistory = [
    { id: 'edit', at: 1000, kind: 'edit', note: { ...data.notes[6], title: 'Earlier' } },
  ]
  data.cards[0].front += ' Revision.'
  data.cards[1].back = 'A different answer'
  data.cards[2].flagged = true
  data.cards[3].suspended = true
  data.cards[4].noteId = 'idea-8'
  const next = { ...data, ...sessions('idea-0') }
  expect(starterOnly(next)).toBe(false)
  expect(exampleWarning(next)).not.toMatch(/one-day check|Flow session/)
  const retained = toggleExamples(next).data
  expect(retained).toMatchObject({
    books: next.books,
    highlights: next.highlights,
    notes: next.notes.slice(0, 7),
    noteHistory: next.noteHistory,
    cards: next.cards.slice(0, 5),
    forecast: next.forecast,
    flow: next.flow,
  })
  expect(hasExamples(retained)).toBe(false)
})

it('removes the actual examples after reading or grading and warns only about their open sessions', () => {
  const { data } = seed()
  data.books[0].page = 1
  data.books[0].opened = 1000
  const graded = gradeCard(data.cards[0], 4)
  data.cards[0] = graded.card
  const unrelated = { ...graded.log, id: 'keep', cardId: 'sample-88' }
  const live = { ...data, logs: [graded.log, unrelated], ...sessions('idea-0') }
  expect(starterOnly(data)).toBe(true)
  expect(exampleWarning(live)).toMatch(/one-day check.*Flow session/)
  const removed = toggleExamples(live).data
  expect(removed).toEqual({
    ...blank(),
    logs: [unrelated],
    boards: [],
    forecast: { totals: live.forecast!.totals },
  })
})

it('keeps duplicate title owners when removing an example could silently redirect a wiki link', () => {
  const { data } = seed()
  const personal = { ...data.notes[0], id: 'mine', body: 'An unrelated note' }
  const author = {
    ...data.notes[0],
    id: 'author',
    title: 'An observation',
    body: '[[Retrieval practice]]',
  }
  const retained = toggleExamples({ ...data, notes: [author, personal, ...data.notes] }).data
  expect(retained.notes).toEqual([author, personal, data.notes[0]])
  expect(hasExamples(retained)).toBe(false)
})

it('round-trips labelled links and missing map steps through v8 and reconnects by ID across title reuse', async () => {
  const { data } = seed()
  const original = data.notes[0]
  const author = {
    ...data.notes[1],
    id: 'idea-case',
    title: 'A personal case',
    links: [original.id],
    descriptions: [{ to: original.id, label: 'tests', reason: 'My explanation' }],
  }
  const map = {
    ...data.boards[0],
    structure: { kind: 'train' as const, steps: [{ noteId: original.id, reason: 'A first step' }] },
  }
  const card = { ...data.cards[0], id: 'sample-case', front: 'What happened?' }
  const after = toggleExamples({
    ...data,
    notes: [...data.notes, author],
    boards: [map],
    cards: [card, ...data.cards],
  }).data
  expect(after.notes).toEqual([author])
  expect(after.cards).toEqual([card])
  expect(after.boards).toEqual([map])
  const backup = await exportBackup(after, async () => {
    throw Error('No books expected')
  })
  expect(await backup.slice(0, 8).text()).toBe('LUMEN-8\n')
  const { data: retained } = await parseBackup(backup)
  expect(retained).toEqual(after)
  const personal = { ...original, id: 'mine', body: 'I took this title for a new topic' }
  const added = toggleExamples({ ...retained, notes: [...retained.notes, personal] })
  const updated = await exportBackup(added.data, async (id) => added.files[id])
  expect(await updated.slice(0, 8).text()).toBe('LUMEN-8\n')
  const current = (await parseBackup(updated)).data
  expect(current.notes.find((n) => n.id === map.structure.steps[0].noteId)).toMatchObject({
    title: original.title + ' (example)',
    body: original.body,
  })
  expect(current.notes.find((n) => n.id === current.cards[0].noteId)?.body).toBe(original.body)
  expect(current.notes[0].descriptions).toEqual(author.descriptions)
  expect(toggleExamples(current).data.notes).toEqual([author, personal])
})

it('accepts different ZIP creation dates but checks the neighboring fields, payload and file size', async () => {
  const { data } = seed()
  const clock = vi.spyOn(Date, 'now')
  function at(date: Date) {
    clock.mockReturnValue(date.getTime())
    return seed().files['guide-0']
  }
  const a = at(new Date(1991, 0, 1, 0, 0, 0))
  const b = at(new Date(2040, 11, 31, 23, 59, 58))
  clock.mockRestore()
  const book = data.books[0]
  const bytes = new Uint8Array(await a.arrayBuffer())
  const later = new Uint8Array(await b.arrayBuffer())
  // Nine entries, two headers per entry, four differing bytes per timestamp.
  expect(bytes.filter((byte, i) => byte !== later[i])).toHaveLength(9 * 2 * 4)
  expect(await sameGuideFile(book, a)).toBe(true)
  expect(await sameGuideFile(book, b)).toBe(true)
  for (const i of [9, 14, 1000, bytes.length - 1]) {
    const changed = bytes.slice()
    changed[i] ^= 1
    expect(await sameGuideFile(book, new Blob([changed]))).toBe(false)
  }
  const longer = new Blob([a, 'x'])
  const read = vi.spyOn(longer, 'arrayBuffer')
  expect(await sameGuideFile(book, longer)).toBe(false)
  expect(read).not.toHaveBeenCalled()
})

it('keeps changed and missing guide entries with identical starter metadata, even after re-adding', async () => {
  const { data, files } = seed()
  const bytes = new Uint8Array(await files['guide-0'].arrayBuffer())
  bytes[1000] ^= 1
  const edited = new Blob([bytes], { type: 'application/epub+zip' })
  const read = async (id: string) => {
    if (id === 'guide-1') throw Error('File unavailable')
    return id === 'guide-0' ? edited : files[id]
  }
  const review = await inspectExamples(data, read)
  expect(review.source).toBe(data)
  expect(review.description).toContain('1 guide, 15 main notes')
  expect(review.notice).toMatch(/Art of Memory.*differs.*Living Systems.*could not be read/)
  const after = review.apply()
  expect(after.files).toEqual({})
  expect(after.data.books).toEqual(data.books.slice(0, 2))
  expect(hasExamples(after.data)).toBe(false)
  expect(starterOnly(after.data)).toBe(false)
  const fresh = await inspectExamples(after.data, read)
  expect(fresh.removing).toBe(false)
  const added = fresh.apply()
  expect(added.files['guide-0']).toBeUndefined()
  expect(added.files['guide-1']).toBeUndefined()
  const check = await inspectExamples(added.data, async (id) => added.files[id] ?? read(id))
  expect(check.description).toContain('3 guides, 15 main notes')
  expect(check.apply().data).toEqual(after.data)
})

it('does not read annotated or unrelated books during a check', async () => {
  const { data, files } = seed()
  data.books[0].bookmarks = [{ page: 2, fraction: 0.1, label: 'Personal' }]
  data.books[1].title = 'Independent guide'
  const read = vi.fn(async (id: string) => files[id])
  const review = await inspectExamples(data, read)
  expect(read.mock.calls).toEqual([['guide-2']])
  expect(review.apply().data.books).toEqual(data.books.slice(0, 2))
})
