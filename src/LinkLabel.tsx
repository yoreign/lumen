import { Tag } from 'lucide-react'
import { useWorkspace } from './context'
import { descriptionFor } from './descriptions'
import { indexNotes } from './links'
import { noteLabel } from './zettel/roles'
import type { Note } from './types'

type Pair = { here: Note; there: Note; direction?: 'in' | 'out' }
function useLabel({ here, there, direction }: Pair) {
  const { data } = useWorkspace()
  if (!direction) return descriptionFor(data.notes, here.id, there.id)
  const reverse = direction === 'in'
  const key = reverse ? there.id + '/' + here.id : here.id + '/' + there.id
  const info = indexNotes(data.notes).labels.get(key)
  if (info) return { info, reverse }
}

// Read a caption in both directions while retaining the source of the claim.
export function LinkLabel({ here, there, reason = false, direction }: Pair & { reason?: boolean }) {
  const { data } = useWorkspace()
  const described = useLabel({ here, there, direction })
  if (!described) return null
  const { info, reverse } = described
  const [a, b] = reverse ? [there, here] : [here, there]
  return (
    <small
      className="link-label"
      title={
        noteLabel(a, data.books) +
        ' ' +
        info.label +
        ' ' +
        noteLabel(b, data.books) +
        (info.reason ? ' — ' + info.reason : '')
      }
    >
      <span>
        {reverse ? '←' : '→'} {info.label}
      </span>
      {reason && info.reason && <span>{info.reason}</span>}
    </small>
  )
}
export function DescribeButton({ here, there, direction }: Pair) {
  const { data, show } = useWorkspace()
  const exists = !!useLabel({ here, there, direction })
  const [from, to] = direction === 'in' ? [there.id, here.id] : [here.id, there.id]
  const label = (exists ? 'Edit description for ' : 'Describe link with ') + noteLabel(there, data.books)
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className="icon-btn describe-button"
      onClick={() => show({ kind: 'describe', from, to, directed: !!direction })}
    >
      <Tag size={15} />
    </button>
  )
}
