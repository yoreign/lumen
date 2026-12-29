import type { Library, Note } from './types'

// A current question can use a note's title as its answer. Keep it out of
// incidental previews until after submission. Deliberate searches still work.
export function pendingAnswer(data: Library) {
  const check = data.forecast?.active
  return check && (check.phase === 'waiting' || check.phase === 'answering') ? check.noteId : undefined
}

// A five-note preview doesn't need to sort the entire library. Keep library
// order for equal timestamps, including ties at the end of the shortlist.
export function latest(notes: Note[], count = 5) {
  const result: Note[] = []
  if (count <= 0) return result
  for (const note of notes) {
    if (result.length === count && note.updated <= result[count - 1].updated) continue
    let i = result.length
    while (i > 0 && note.updated > result[i - 1].updated) i--
    result.splice(i, 0, note)
    if (result.length > count) result.pop()
  }
  return result
}
