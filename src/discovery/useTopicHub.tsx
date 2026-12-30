import { useMemo, useState } from 'react'
import { useWorkspace, byDate } from '../context'
import { mapped } from '../maps/workspace'
import type { Suggestion } from './rank'

// Scope the pool before local semantic lookup and before a Codex preview.
// The hub filters candidates only. Its membership never counts as a link.
export function useTopicHub(all: Suggestion[] | undefined, reset: () => void) {
  const { data } = useWorkspace()
  const [id, setId] = useState('')
  const hubs = useMemo(
    () =>
      (data.boards ?? [])
        .filter(mapped)
        .filter((board) => !board.hidden && board.structure.kind === 'hub')
        .sort(byDate),
    [data.boards],
  )
  const hub = hubs.find((board) => board.id === id)
  const found = useMemo(() => {
    if (!hub) return all
    const members = new Set(hub.structure.steps.map((s) => s.noteId))
    return all?.filter(({ n }) => members.has(n.id))
  }, [all, hub])
  const filterHub = hubs.length > 0 && (
    <select
      aria-label="Narrow to a Topic hub"
      value={hub?.id ?? ''}
      onChange={(e) => {
        setId(e.target.value)
        reset()
      }}
    >
      <option value="">All topics</option>
      {hubs.map((board) => (
        <option key={board.id} value={board.id}>
          Topic hub · {board.title}
        </option>
      ))}
    </select>
  )
  return { found, filterHub }
}
