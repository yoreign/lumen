import { memo, useMemo, useState } from 'react'
import { rankedMatches, titleMatches } from './search'
import { useWorkspace } from './context'
import { noteLabel, referencePlace, titleFromText } from './zettel/roles'
import type { Book, Note } from './types'

function optionText(note: Note, books: Book[]) {
  const label = noteLabel(note, books) || 'Untitled note'
  if (note.role !== 'reference' || !note.source) return label
  const extra = note.source.quote.trim() ? referencePlace(note.source, books) : titleFromText(note.body)
  return extra ? label + ' · ' + extra : label
}

// Keep native keyboard and phone selectors without constructing a DOM option
// for every note in a large graph. Keep the chosen item while filtering.
export const NoteSelect = memo(function NoteSelect({
  items,
  value,
  label,
  choose,
  optional = false,
  emptyLabel = 'No second note',
  placeholder,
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
  const { books } = useWorkspace().data
  const [term, setTerm] = useState('')
  const filter = items.length > 100
  const entries = useMemo(
    () => filter && items.some((item) => item.role === 'reference'),
    [items, filter],
  )
  const matches = useMemo(() => {
    if (!filter) return items
    if (!entries || !term.trim()) return titleMatches(items, term, 61)
    const rank = rankedMatches<Note>(term, 61)
    for (const item of items) {
      rank.add(
        item.address === term.trim() ? item.address : noteLabel(item, books),
        () =>
          item.role === 'reference'
            ? [optionText(item, books), item.source?.quote, item.body, ...item.tags].join(' ')
            : (item.address ?? ''),
        () => item,
      )
      if (rank.full()) break
    }
    return rank.results()
  }, [items, term, filter, entries, books])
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
            placeholder={placeholder ?? (entries ? 'Find a note or passage…' : 'Find a note by title…')}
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
              ? entries
                ? 'No matching notes or passages'
                : 'No matching titles'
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
        {value && !list.includes(value) && <option value={value.id}>{optionText(value, books)}</option>}
        {list.map((n) => (
          <option value={n.id} key={n.id}>
            {optionText(n, books)}
          </option>
        ))}
      </select>
    </div>
  )
})
