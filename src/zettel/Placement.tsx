import { useMemo } from 'react'
import { GitBranch } from 'lucide-react'
import { useWorkspace, byDate } from '../context'
import { NoteSelect } from '../NoteSelect'
import { isMain, nextAddress, validPredecessor } from './branches'
import { useAddresses } from './useAddresses'
import './branches.css'

export function AddressToggle() {
  const [shown, choose] = useAddresses()
  return (
    <label className="address-setting">
      <input type="checkbox" checked={shown} onChange={(e) => choose(e.target.checked)} />
      Show Folgezettel IDs
    </label>
  )
}

export function Placement({
  predecessor,
  onChange,
  noteId,
  address,
  created,
}: {
  predecessor?: string
  onChange: (id?: string) => void
  noteId?: string
  address?: string
  created?: number
}) {
  const { data } = useWorkspace()
  const [shown] = useAddresses()
  const choices = useMemo(
    () =>
      data.notes
        .filter((n) => isMain(n) && n.id !== noteId)
        .sort(byDate)
        .map((n) => (shown && n.address ? { ...n, title: n.address + ' · ' + n.title } : n)),
    [data.notes, noteId, shown],
  )
  const parent = choices.find((n) => n.id === predecessor)
  const valid = useMemo(
    () => validPredecessor(data.notes, noteId, predecessor),
    [data.notes, noteId, predecessor],
  )
  const id = useMemo(
    () =>
      !shown || !valid ? undefined : (address ?? nextAddress(data.notes, predecessor, data.noteHistory)),
    [shown, valid, address, data.notes, predecessor, data.noteHistory],
  )
  return (
    <section className="main-placement stack" aria-label="Train of thought">
      <div className="between wrap">
        <strong>
          <GitBranch size={15} /> Train of thought
        </strong>
        <AddressToggle />
      </div>
      {address ? (
        <span>{parent ? 'Continues from ' + parent.title : 'Starts a new train'}</span>
      ) : (
        <>
          <span>
            {parent
              ? 'Continues from ' + parent.title
              : 'Continue from a main note or start a new train.'}
          </span>
          <NoteSelect
            items={choices}
            value={parent}
            choose={(value) => onChange(value || undefined)}
            label="Continue from a main note"
            optional
            emptyLabel="Start a new train"
            placeholder="Find an earlier idea by title or ID…"
          />
        </>
      )}
      {!valid && (
        <div role="alert" className="row wrap">
          Choose an available main note.
          <button type="button" className="inline-action" onClick={() => onChange(undefined)}>
            Start a new train
          </button>
        </div>
      )}
      {(id || created !== undefined) && (
        <small>
          {id && (
            <span>
              {address ? 'ID' : 'Next ID'} <b>{id}</b>
            </span>
          )}
          {created !== undefined && <span>Created {new Date(created).toLocaleDateString()}</span>}
        </small>
      )}
    </section>
  )
}
