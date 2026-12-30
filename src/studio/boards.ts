import type { Board, Library } from '../types'
import { isMain } from '../zettel/branches'
import { uid } from '../utils'

export function newBoard(title: string): Board {
  const now = Date.now()
  return { id: uid(), title: title.trim(), created: now, updated: now, items: [], draft: '' }
}
export function putBoard(data: Library, board: Board) {
  const boards = data.boards ?? []
  const i = boards.findIndex((b) => b.id === board.id)
  if (board.structure && board.structure.steps !== boards[i]?.structure?.steps) {
    // A removed main note can keep its old place until the reader restores
    // or removes the step. Never accept a fresh missing or non-main member.
    const previous = new Set(boards[i]?.structure?.steps.map((s) => s.noteId))
    const byId = new Map(data.notes.map((n) => [n.id, n]))
    for (const { noteId } of board.structure.steps) {
      const note = byId.get(noteId)
      if (note ? !isMain(note) : !previous.has(noteId)) return { ...data, boards }
    }
  }
  const next = { ...board, updated: Date.now() }
  return { ...data, boards: i < 0 ? [...boards, next] : boards.map((b) => (b === boards[i] ? next : b)) }
}
export function getBoard(data: Library, id?: string) {
  const boards = data.boards ?? []
  if (id) return boards.find((b) => b.id === id)
  return boards.reduce<Board | undefined>((a, b) => (!a || b.updated > a.updated ? b : a), undefined)
}
