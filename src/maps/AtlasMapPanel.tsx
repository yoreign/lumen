import { ArrowRight, Route, Waypoints, X } from 'lucide-react'
import { useWorkspace } from '../context'
import { indexIdeas } from '../links'
import { Paged } from '../Paged'
import type { Note } from '../types'
import { useAddresses } from '../zettel/useAddresses'
import { enterMap, mapLabel, type MapBoard } from './workspace'

export function AtlasMapPanel({
  board,
  close,
  choose,
}: {
  board: MapBoard
  close: () => void
  choose: (note: Note) => void
}) {
  const w = useWorkspace()
  const [shown] = useAddresses()
  const { byId } = indexIdeas(w.data.notes)
  const { kind, premise, steps } = board.structure
  const Glyph = kind === 'train' ? Route : Waypoints
  const members = steps.flatMap((step, i) => {
    const note = byId.get(step.noteId)
    return note ? [{ note, step, number: i + 1 }] : []
  })
  return (
    <aside className="atlas-panel stack">
      <div className="between">
        <div className="eyebrow">
          <Glyph size={16} />
          {mapLabel(kind)}
        </div>
        <button className="icon-btn" aria-label="Collapse map" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <h1 aria-live="polite">{board.title}</h1>
      {premise && <p>{premise}</p>}
      <button className="btn primary" onClick={() => enterMap(w, board.id)}>
        {kind === 'train' ? 'Open structure note' : 'Open Topic hub'} <ArrowRight size={16} />
      </button>
      <p>Dashed lines show membership. Follow a main note to see its links.</p>
      <div className="atlas-neighbors">
        <h3>Main notes · {members.length}</h3>
        <Paged items={members} label="map members">
          {({ note, step, number }) => (
            <button key={note.id} onClick={() => choose(note)} className="atlas-member">
              <span>
                {kind === 'train' && number + '. '}
                {shown && note.address && note.address + ' · '}
                {note.title}
              </span>
              {step.reason && <small className="muted">{step.reason}</small>}
            </button>
          )}
        </Paged>
        {!members.length && <span className="muted">Choose main notes in Maps.</span>}
      </div>
    </aside>
  )
}
