import { memo, useMemo, useState } from 'react'
import { titleMatches } from './search'
import type { Note } from './types'

// Keep native keyboard and phone selectors without constructing a DOM option
// for every note in a large graph. Keep the chosen item while filtering.
export const NoteSelect = memo(function NoteSelect({
  items,
  value,
  label,
  choose,
  optional = false,
  emptyLabel = 'No second note',
  placeholder = 'Find a note by title…',
  initialFocus = false,
  clearOnSearch = false,
}: {
  items: Note[]
  value?: Note
  label: string
  choose: (id: string) => void
  optional?: boolean
  emptyLabel?: string
  placeholder?: string
  initialFocus?: boolean
  clearOnSearch?: boolean
}) {
  const [term, setTerm] = useState('')
  const filter = items.length > 100
  const matches = useMemo(() => (filter ? titleMatches(items, term, 61) : items), [items, term, filter])
  const short = filter && matches.length > 60
  const list = short ? matches.slice(0, 60) : matches
  function chooseNote(id: string) {
    choose(id)
    setTerm('')
  }
  return (
    <div className="stack note-select">
      {filter && (
        <>
          <input
            data-initial-focus={initialFocus || undefined}
            aria-label={'Filter notes for ' + label}
            placeholder={placeholder}
            value={term}
            onChange={(e) => {
              setTerm(e.target.value)
              if (clearOnSearch && value) choose('')
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape' && term) {
                e.preventDefault()
                setTerm('')
              }
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault()
                if (!e.repeat && matches[0]) chooseNote(matches[0].id)
              }
            }}
          />
          <small role="status">
            {!matches.length
              ? 'No matching titles'
              : short
                ? 'Showing the first 60 matches'
                : matches.length + (matches.length === 1 ? ' match' : ' matches')}
            {!!term && !!matches.length ? ' · Enter selects the first' : ''}
          </small>
        </>
      )}
      <select
        aria-label={label}
        data-initial-focus={(initialFocus && !filter) || undefined}
        value={value?.id ?? ''}
        onChange={(e) => chooseNote(e.target.value)}
      >
        {optional && <option value="">{emptyLabel}</option>}
        {value && !list.includes(value) && (
          <option value={value.id}>{value.title || 'Untitled note'}</option>
        )}
        {list.map((n) => (
          <option value={n.id} key={n.id}>
            {n.title || 'Untitled note'}
          </option>
        ))}
      </select>
    </div>
  )
})
