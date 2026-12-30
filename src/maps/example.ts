import type { Board, Library, MapStep } from '../types'
import { starterGuide, starterNote } from '../seedContent'
import type { MapBoard } from './workspace'

// An invitation, never an automatic change to the starter library.
export const exampleFirstNote = 'idea-3'
const route: MapStep[] = [
  {
    noteId: exampleFirstNote,
    reason: 'Start with the puzzle. A passage looks obvious until the book closes.',
  },
  {
    noteId: 'idea-0',
    reason: 'Replace the feeling of knowing with an attempt to reconstruct the idea.',
  },
  {
    noteId: 'idea-2',
    level: 1,
    reason: 'A question can focus an attempt without giving the answer away.',
  },
  { noteId: 'idea-5', reason: 'Use the gap between the attempt and the text to choose a correction.' },
  { noteId: 'idea-6', level: 1, reason: 'What could go wrong if the correction comes too late?' },
  { noteId: 'idea-1', reason: 'Return after a delay to see what survived without the page.' },
]
export const exampleTitle = 'When should I close the book?'
export const exampleTrainId = 'sample-train'
const premise = 'How can I tell the difference between recognizing an idea and being able to use it?'

export function canIllustrate(data: Library) {
  // A returning reader's own maps take priority. Keep the identity reserved
  // even after someone removes the outline and keeps the Studio board.
  if (data.boards?.some((b) => b.structure || b.id === exampleTrainId || b.title === exampleTitle))
    return false
  const wanted = new Set(route.map((step) => step.noteId))
  const guides = new Set(data.books.filter(starterGuide).map((book) => book.id))
  for (const n of data.notes) {
    if (
      (n.role ?? 'main') === 'main' &&
      wanted.has(n.id) &&
      starterNote(n) &&
      n.source &&
      guides.has(n.source.bookId)
    )
      wanted.delete(n.id)
    if (!wanted.size) return true
  }
  return false
}

export function exampleTrain(): MapBoard {
  const now = Date.now()
  return {
    id: exampleTrainId,
    title: exampleTitle,
    created: now,
    updated: now,
    items: [],
    draft: '',
    structure: { kind: 'train', premise, steps: route.map((s) => ({ ...s })) },
  }
}

// Compare the actual work. putBoard updates timestamps even on first use,
// and restoring a backup can reorder the properties of each step.
export function unchangedTrain(board: Board) {
  if (board.id !== exampleTrainId) return false
  const {
    title,
    items,
    draft,
    structure,
    id: _id,
    created: _created,
    updated: _updated,
    ...work
  } = board
  return (
    title === exampleTitle &&
    !items.length &&
    draft === '' &&
    Object.values(work).every((field) => field === undefined) &&
    structure?.kind === 'train' &&
    !structure.showInConnections &&
    structure.premise === premise &&
    structure.steps.length === route.length &&
    structure.steps.every(
      (s, i) =>
        s.noteId === route[i].noteId && s.level === route[i].level && s.reason === route[i].reason,
    )
  )
}
