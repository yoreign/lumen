import { useWorkspace } from '../context'
import { indexIdeas } from '../links'
import { starterNote } from '../seedContent'
import { useTour, type Step } from './run'

// The header tabs, guide tiles and number keys all start the same trial.
// Outside the guide the tabs use ordinary workspace navigation.
export function useGuide() {
  const { data, page, go, openNote, openSource, show } = useWorkspace()
  const { run, update } = useTour()
  const index = page === 'tour' ? indexIdeas(data.notes) : undefined
  const example = index?.byId.get('idea-0')
  const note =
    index &&
    (index.byId.get(run.id) ??
      (example && starterNote(example) ? example : index.byId.values().next().value))
  const visited = note?.id === run.id ? run.visited : []
  const book = note?.source && data.books.find((b) => b.id === note.source?.bookId)
  const linked = (note && index?.adjacent.get(note.id)?.size) ?? 0
  const board =
    note && data.boards?.find((b) => !b.hidden && b.items.some((item) => item.noteId === note.id))

  function choose(id: string) {
    update({ id, visited: [] })
  }
  function start(step: Step) {
    if (!note) return
    update({ id: note.id, step, visited })
    if (step === 'read')
      return book && note.source ? openSource(note.source, 'preview') : openNote(note.id)
    if (step === 'studio') {
      if (!board) return show({ kind: 'pin', material: { noteId: note.id } })
      return go('studio', board.id)
    }
    if (step === 'desk') return go('desk')
    go(step, note.id)
  }
  return { note, visited, book, linked, board, choose, start }
}
