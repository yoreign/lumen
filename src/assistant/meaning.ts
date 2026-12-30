import type { Note } from '../types'
import { cosine, type Model } from './vectors'

export type Passage = Pick<Note, 'title' | 'body' | 'source'>
export const resultLimit = 12
const minSimilarity = 0.22
// No note ID, metadata, attachment, or complete document enters the
// encoder. A citation supplies text only for an otherwise empty note.
export function modelText(note: Passage) {
  const title = note.title.slice(0, 240).trim()
  const body = note.body.slice(0, 1600).trim() || note.source?.quote.slice(0, 1600).trim()
  return [title, body].filter(Boolean).join(' ')
}

type Candidate = { position: number; similarity: number }
export function compareTo(model: Model, text: string) {
  const original = model.embed(text)
  const matches: Candidate[] = []
  let position = 0
  function add(candidate: string) {
    const order = position++
    if (!candidate) return
    const similarity = cosine(original, model.embed(candidate))
    // Use a small floor to omit unrelated or empty vectors. Never present
    // this number as a probability that two claims support one another.
    if (
      similarity < minSimilarity ||
      (matches.length === resultLimit && similarity <= matches.at(-1)!.similarity)
    )
      return
    matches.push({ position: order, similarity })
    matches.sort((a, b) => b.similarity - a.similarity || a.position - b.position)
    if (matches.length > resultLimit) matches.pop()
  }
  return { add, positions: () => matches.map((m) => m.position) }
}
