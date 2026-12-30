import { useMemo } from 'react'
import { useWorkspace, type Workspace } from '../context'
import { getBoard, putBoard } from '../studio/boards'
import type { Board } from '../types'
import { canIllustrate, exampleTrain, exampleTrainId } from './example'
import { enterMap, mapped, type MapBoard } from './workspace'

// Match the index's stable order for equally recent work. A writing-only
// Studio board should not displace the learner's last named map.
export function recentMap(boards: Board[] = []) {
  let chosen: MapBoard | undefined
  for (const b of boards) if (mapped(b) && (!chosen || b.updated > chosen.updated)) chosen = b
  return chosen
}

export function useHomeMap() {
  const { data } = useWorkspace()
  const board = useMemo(() => recentMap(data.boards), [data.boards])
  const sample = useMemo(() => !board && canIllustrate(data), [data.notes, data.books, data.boards])
  return { board, sample }
}

// Opening a passage is read-only. Materialize a train only on the explicit
// sample action. Never replace a learner's map if a second tab took the ID.
export function openExample(w: Workspace) {
  const data = w.store.snapshot().data
  const existing = getBoard(data, exampleTrainId)
  if (existing || !canIllustrate(data)) {
    w.toast('Your library changed. Choose a map to continue.')
    w.go('maps')
    return
  }
  const board = exampleTrain()
  w.write((d) => putBoard(d, board))
  enterMap(w, board.id, board.structure.steps[0].noteId)
}
