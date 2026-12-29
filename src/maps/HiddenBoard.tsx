import { EyeOff } from 'lucide-react'
import type { Board } from '../types'
import { useWorkspace } from '../context'

export function HiddenBoard({ board }: { board: Board }) {
  const { go } = useWorkspace()
  return (
    <div className="empty-state">
      <EyeOff size={25} />
      <h2>Writing from memory</h2>
      <p>The notes for “{board.title}” are hidden. Show sources in Studio to work with this map.</p>
      <div className="row wrap">
        <button className="btn" onClick={() => go('maps')}>
          All maps
        </button>
        <button className="btn primary" onClick={() => go('studio', board.id)}>
          Resume in Studio
        </button>
      </div>
    </div>
  )
}
