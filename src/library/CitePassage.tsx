import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, ChevronRight, FileText, Link2, PenLine } from 'lucide-react'
import { byDate, useWorkspace } from '../context'
import { afterSave, hasOpenEdit } from '../drafts'
import Modal from '../Modal'
import { fromHighlight, samePassage } from '../passages'
import { titleMatches } from '../search'
import type { Note, Source } from '../types'
import { isMain } from '../zettel/branches'
import { addCitation, ensureEntry, entryForSource, sourcesOf, sameCitation } from '../zettel/references'
import { pendingAnswer } from '../recentNotes'
import { saveNote } from '../versions'
import './citePassage.css'

export default function CitePassage({ source }: { source: Source }) {
  const { data, store, show, toast, write, edit } = useWorkspace()
  const book = data.books.find((b) => b.id === source.bookId)
  const hidden = pendingAnswer(data)
  const options = useMemo(
    () =>
      data.notes
        .filter(
          (n) => isMain(n) && n.id !== hidden && !sourcesOf(n).some((s) => sameCitation(s, source)),
        )
        .sort(byDate),
    [data.notes, source, hidden],
  )
  const [query, setQuery] = useState('')
  const matches = useMemo(() => titleMatches(options, query, 6), [options, query])
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<Note>()
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const active = useRef<HTMLButtonElement>(null)
  const locked = useMemo(() => selected && hasOpenEdit(selected.id), [selected])
  useLayoutEffect(() => {
    if (selected) active.current?.focus()
    else input.current?.focus()
  }, [selected])
  function attach() {
    if (!selected) return
    // Protect the saved version that the learner actually previewed. A
    // pending editor could otherwise silently remove this source on save.
    const { data: live, status } = store.snapshot()
    if (status !== 'saved' && status !== 'saving') {
      setError('Resolve the library save issue before adding a citation.')
      return
    }
    const mark = source.highlightId && live.highlights.find((h) => h.id === source.highlightId)
    if (
      !book ||
      !live.books.some((b) => b.id === book.id) ||
      (source.highlightId && (!mark || !samePassage(source, fromHighlight(mark)))) ||
      !live.notes.includes(selected) ||
      (source.entryId && !entryForSource(live, source)) ||
      !options.includes(selected) ||
      hasOpenEdit(selected.id)
    ) {
      setError('This note or passage changed. Close and reopen the citation to check it.')
      return
    }
    write((d) => {
      const bound = ensureEntry(d, source)
      return saveNote(
        bound.data,
        selected,
        addCitation({ ...selected, updated: Date.now() }, bound.source),
      )
    })
    show(null)
    afterSave(store, () => toast('Citation added', { kind: 'note', id: selected.id }), true)
  }
  return (
    <Modal kind="cite" dismiss={() => show(null)}>
      <div className="stack cite-passage">
        <h2>Add a citation</h2>
        <div>
          <div className="row cite-reference">
            <BookOpen size={16} />
            <span className="truncate">{book?.title ?? 'Source'}</span>
            <span>
              {book?.format === 'pdf' ? 'Page' : 'Section'} {source.page}
            </span>
          </div>
          <blockquote className="source-quote" tabIndex={0}>
            {source.quote || entryForSource(data, source)?.body || 'Page comment'}
          </blockquote>
        </div>
        {!selected ? (
          <>
            {options.length ? (
              <div className="stack cite-search">
                <label htmlFor="cite-title">
                  Choose a main note that doesn’t cite this passage yet.
                </label>
                <input
                  ref={input}
                  data-initial-focus
                  id="cite-title"
                  aria-label="Find a main note by title"
                  placeholder="Find a main note by title…"
                  type="text"
                  role="combobox"
                  autoComplete="off"
                  aria-autocomplete="list"
                  aria-expanded={!!matches.length}
                  aria-controls="cite-options"
                  aria-activedescendant={matches[index] ? 'cite-option-' + index : undefined}
                  value={query}
                  onChange={(e) => {
                    setIndex(0)
                    setQuery(e.target.value)
                  }}
                  onKeyDown={(e) => {
                    if (
                      !matches.length ||
                      e.nativeEvent.isComposing ||
                      e.metaKey ||
                      e.ctrlKey ||
                      e.altKey
                    )
                      return
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      if (!e.repeat) setSelected(matches[index])
                    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                      e.preventDefault()
                      const next =
                        (index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length
                      setIndex(next)
                      document
                        .getElementById('cite-option-' + next)
                        ?.scrollIntoView({ block: 'nearest' })
                    }
                  }}
                />
                <div
                  role="listbox"
                  id="cite-options"
                  aria-label="Available main notes"
                  hidden={!matches.length}
                >
                  {matches.map((note, i) => (
                    <button
                      className="row"
                      type="button"
                      role="option"
                      key={note.id}
                      id={'cite-option-' + i}
                      tabIndex={-1}
                      aria-selected={i === index}
                      onClick={() => {
                        setIndex(i)
                        setSelected(note)
                      }}
                    >
                      <FileText size={15} />
                      <span className="grow truncate">{note.title}</span>
                      <ChevronRight size={14} />
                    </button>
                  ))}
                </div>
                {!matches.length && <p role="status">No matching note. Try a different title.</p>}
              </div>
            ) : (
              <p role="status">
                {data.notes.some(isMain)
                  ? 'No other main notes are available for this passage.'
                  : 'Write your first main note about this passage.'}
              </p>
            )}
            <button
              data-initial-focus={options.length ? undefined : true}
              className="inline-action cite-new"
              onClick={() => edit({ source })}
            >
              <PenLine size={15} /> Create main note
            </button>
          </>
        ) : (
          <>
            <div className="stack cite-preview" tabIndex={0}>
              <h3>{selected.title}</h3>
              {selected.tags.length > 0 && <small className="muted">{selected.tags.join(' · ')}</small>}
              {selected.question && <strong>{selected.question}</strong>}
              {selected.body && <p>{selected.body}</p>}
            </div>
            {locked ? (
              <p role="status">
                This note has unfinished changes. Finish the edit first, then cite the passage.
              </p>
            ) : (
              <p className="muted">
                This passage will appear under Sources. Existing citations and flashcards stay in place.
              </p>
            )}
            {error && (
              <p className="danger-text" role="alert">
                {error}
              </p>
            )}
            <div className="modal-actions wrap">
              <button
                className="btn"
                onClick={() => {
                  setSelected(undefined)
                  setError('')
                }}
              >
                Change main note
              </button>
              <button
                className="btn primary"
                ref={active}
                onClick={locked ? () => edit(selected) : attach}
                onKeyDown={(e) => {
                  if ((e.repeat || e.nativeEvent.isComposing) && e.key === 'Enter') e.preventDefault()
                }}
              >
                {locked ? (
                  <>
                    <PenLine size={16} /> Resume main note
                  </>
                ) : (
                  <>
                    <Link2 size={17} /> Attach citation
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
