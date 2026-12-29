import type { Board, Library } from '../types'
import { uid } from '../utils'

export function newBoard(title: string): Board {
  const now = Date.now()
  return { id: uid(), title: title.trim(), created: now, updated: now, items: [], draft: '' }
}
export function putBoard(data: Library, board: Board) {
  const boards = data.boards ?? []
  const i = boards.findIndex((b) => b.id === board.id)
  const next = { ...board, updated: Date.now() }
  return { ...data, boards: i < 0 ? [...boards, next] : boards.map((b) => (b === boards[i] ? next : b)) }
}
export function getBoard(data: Library, id?: string) {
  const boards = data.boards ?? []
  if (id) return boards.find((b) => b.id === id)
  return boards.reduce<Board | undefined>((a, b) => (!a || b.updated > a.updated ? b : a), undefined)
}
