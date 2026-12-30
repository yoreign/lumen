import { isMain } from '../zettel/branches'
import type { Library, Evidence } from '../types'
import { removeStep } from './model'
import { uid } from '../utils'

/** Older outlines could number a fleeting note or a reading entry. Retain
 * its identity, the reader's reason, and all existing evidence. Promote any
 * children by one level, as for an explicit removal from the outline. */
export function separateMapSources(data: Library) {
  let moved = 0
  if (!data.boards?.some((b) => b.structure?.steps.length)) return { data, moved }
  const captures = new Map(data.notes.filter((n) => !isMain(n)).map((n) => [n.id, n]))
  if (!captures.size) return { data, moved }
  const boards = data.boards.map((board) => {
    if (!board.structure) return board
    let structure = board.structure
    const items = [...board.items]
    for (const [pos, step] of board.structure.steps.entries()) {
      const note = captures.get(step.noteId)
      if (!note) continue
      const index = items.findIndex(
        (item) => item.noteId === note.id || item.source?.entryId === note.id,
      )
      const pin: Evidence =
        index < 0 ? { id: uid(), title: note.title, lane: 'support', noteId: note.id } : items[index]
      const detail = 'Former step ' + (pos + 1) + (step.reason ? ' · ' + step.reason : '')
      const memo = pin.memo ? pin.memo + '\n\n' + detail : detail
      if (index < 0) items.push({ ...pin, memo })
      else items[index] = { ...pin, memo }
      structure = removeStep(structure, step.noteId)
      moved++
    }
    return structure === board.structure ? board : { ...board, items, structure }
  })
  return { data: moved ? { ...data, boards } : data, moved }
}
