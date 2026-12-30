import type { Board, Structure } from '../types'
import type { Store } from '../store'
import type { Workspace } from '../context'
import { getBoard } from '../studio/boards'

export type MapBoard = Board & { structure: Structure }
export const mapped = (b: Board | undefined): b is MapBoard => !!b?.structure
export const mapLabel = (kind: Structure['kind']) =>
  kind === 'train' ? 'Train of thought' : 'Topic hub'

export type MapAction =
  | {
      kind: 'mapDetails'
      boardId?: string
      noteIds?: string[]
      title?: string
      layout?: Structure['kind']
    }
  | { kind: 'placeOnMap'; noteIds: string[]; layout?: Structure['kind'] }
  | { kind: 'mapMembers'; boardId: string }
  | { kind: 'mapReason'; boardId: string; noteId: string }
  | { kind: 'mapIdeas'; boardId: string; noteId: string; onLinked: (id: string) => void }

// A cursor is a view preference. Selecting a step should not modify a
// board, change its date, put text in the URL, or create Back entries.
// Choosing a draft must reopen the editor even on the same pair. Keep the
// navigation request stable when the learner starts a fresh attempt there.
export type PairDraft = { key: string; request?: string }
type Cursor = { member: string; partner?: string; draft?: PairDraft }
const cursors = new WeakMap<Store, Map<string, Cursor>>()
export function rememberStep(
  store: Store,
  boardId: string,
  member: string,
  partner?: string,
  draft?: PairDraft,
) {
  const positions = cursors.get(store) ?? new Map<string, Cursor>()
  positions.set(boardId, { member, partner, draft })
  cursors.set(store, positions)
}
export function lastStep(store: Store, board: MapBoard) {
  const step = cursors.get(store)?.get(board.id)?.member
  return board.structure.steps.find((s) => s.noteId === step)?.noteId ?? board.structure.steps[0]?.noteId
}
export function lastPair(store: Store, board: MapBoard) {
  return cursors.get(store)?.get(board.id)
}
export function enterMap(w: Workspace, boardId: string, member?: string) {
  if (member) rememberStep(w.store, boardId, member)
  w.go('maps', boardId)
}
export function activeMap({ page, id, data }: Pick<Workspace, 'page' | 'id' | 'data'>) {
  if (page !== 'studio' && !((page === 'maps' || page === 'bridge') && id)) return
  const b = getBoard(data, id)
  return mapped(b) ? b : undefined
}
