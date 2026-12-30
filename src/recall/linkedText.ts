import { formulas } from '../math/syntax'
import type { Note, NoteVersion } from '../types'
import type { Flashcard } from './types'

// A fill-in-the-blank prompt and its hidden term belong together.
export function plainCardText(text: string) {
  return !/\[(?:…|\.{3})\]|\{\{c\d+::/i.test(text) && !formulas(text).length
}

// Only text is eligible for copying. The card owns its deck and citation.
export function linkedNoteText(note: Note) {
  const front = note.question?.trim()
  const back = note.body.trim() || note.source?.quote
  const part = (label: string, text?: string) =>
    text?.trim() ? { label, text, plain: plainCardText(text) } : undefined
  return {
    front: part('Question', front),
    back: part(note.body.trim() ? 'Answer' : 'Answer from source quote', back),
  }
}

// A timestamp cannot distinguish an intentional paraphrase from a copied
// answer. Require both sides of the same version, and a new usable answer.
// Check only the currently revealed card. Cards and history are immutable.
export function earlierAnswer(card: Flashcard, notes: Note[], history?: NoteVersion[]) {
  if (!card.noteId || card.figure || !history?.length) return false
  const front = card.front.trim()
  const back = card.back.trim()
  if (!front || !back) return false
  const matches = history.some(
    ({ kind, note }) =>
      kind === 'edit' &&
      note.id === card.noteId &&
      note.question?.trim() === front &&
      (note.body.trim() || note.source?.quote.trim()) === back,
  )
  if (!matches || !plainCardText(front) || !plainCardText(back)) return false
  const linked = notes.find((n) => n.id === card.noteId)
  if (!linked) return false
  const current = linkedNoteText(linked)
  return !!current.back?.plain && current.front?.plain !== false && current.back.text.trim() !== back
}
