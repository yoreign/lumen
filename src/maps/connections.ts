import type { Board, Note } from '../types'
import { indexIdeas } from '../links'
import { mapped, type MapBoard } from './workspace'

// Display nodes are scoped to this canvas. The slash is outside Lumen's
// persisted ID alphabet. Never pass these nodes to the note index, ranking,
// path search, or flashcard creator. A membership is not an idea link.
export function connectionNodes(notes: Note[], boards: Board[] = []) {
  const ideas = indexIdeas(notes)
  const maps = new Map<string, MapBoard>()
  const members: [string, string][] = []
  const main = [...ideas.byId.values()]
  const nodes = [...main]
  for (const board of boards) {
    if (!mapped(board) || board.hidden) continue
    if (board.structure.kind !== 'hub' && !board.structure.showInConnections) continue
    const id = '/map/' + board.id
    maps.set(id, board)
    const { title, created, updated } = board
    nodes.push({ id, title, created, updated, tags: [], links: [], body: '' })
    for (const { noteId } of board.structure.steps) {
      if (ideas.byId.has(noteId)) members.push([id, noteId])
    }
  }
  const predecessors = new Map(
    main.flatMap((n) => (n.predecessor ? [[n.id, n.predecessor] as const] : [])),
  )
  return { nodes, main, maps, members, predecessors, byNode: new Map(nodes.map((n) => [n.id, n])) }
}

export function verifiedTrain(notes: Note[], path: string[]) {
  if (path.length < 2 || new Set(path).size !== path.length) return
  const { byId, outgoing } = indexIdeas(notes)
  const steps: Note[] = []
  const directions: ('forward' | 'backward' | 'both')[] = []
  for (const id of path) {
    const note = byId.get(id)
    if (!note) return
    const previous = steps.at(-1)
    if (previous) {
      const forward = outgoing.get(previous.id)?.includes(note)
      const back = outgoing.get(note.id)?.includes(previous)
      if (!forward && !back) return
      directions.push(forward && back ? 'both' : forward ? 'forward' : 'backward')
    }
    steps.push(note)
  }
  return { steps, directions }
}
