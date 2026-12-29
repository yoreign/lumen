import { afterSave } from '../drafts'
import { useMemo, useRef, useState } from 'react'
import { BookOpenCheck, Check, Library, Pin, Plus, Search, X } from 'lucide-react'
import { useWorkspace } from '../context'
import { BookCover } from '../Desk'
import { PageButtons } from '../Paged'
import type { Book } from '../types'
import {
  bookMatches,
  cleanShelf,
  deskPlaces,
  listShelves,
  saveShelf,
  shelved,
  shelfKey,
  shelfNames,
} from './shelves'
import './organizers.css'

function ShelfInput({ names, onChange }: { names: string[]; onChange: (items: string[]) => void }) {
  const { data } = useWorkspace()
  const shelves = useMemo(() => listShelves(data.books).names, [data.books])
  const [term, setTerm] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const key = shelfKey(term)
  const available = shelves.filter((s) => !names.some((name) => shelfKey(name) === s.key))
  const options = available.filter((s) => s.key.includes(key)).slice(0, 5)

  function add(raw: string) {
    const value = cleanShelf(raw)
    if (!value) return
    const existing = shelves.find((s) => s.key === shelfKey(value))
    onChange(shelfNames([...names, existing?.name ?? value]))
    setTerm('')
    field.current?.focus()
  }

  return (
    <div className="edit-shelves">
      <label htmlFor="new-membership">Shelves</label>
      {names.length > 0 && (
        <div className="row wrap">
          {names.map((name) => (
            <button
              key={name}
              className="in-shelf"
              type="button"
              aria-label={'Take off shelf ' + name}
              onClick={() => onChange(names.filter((s) => s !== name))}
            >
              <span>{name}</span> <X size={14} />
            </button>
          ))}
        </div>
      )}
      <div className="row">
        <input
          id="new-membership"
          className="grow"
          placeholder="Add to a shelf…"
          value={term}
          name="pending"
          ref={field}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              add(term)
            }
          }}
          onChange={(e) => setTerm(e.target.value)}
        />
        <button className="btn" type="button" disabled={!key} onClick={() => add(term)}>
          <Plus size={16} /> Add
        </button>
      </div>
      {options.length > 0 && (
        <div className="row wrap">
          {options.map((item) => (
            <button key={item.key} type="button" onClick={() => add(item.name)}>
              <Plus size={13} />
              <span>{item.name}</span>
            </button>
          ))}
        </div>
      )}
      {Array.from(term.trim()).length > 60 && <small>Only the first 60 characters are kept.</small>}
    </div>
  )
}

export function BookDetails({ id }: { id: string }) {
  const { data, write, show, toast, store } = useWorkspace()
  const book = data.books.find((b) => b.id === id)
  const [names, setNames] = useState(() => shelfNames(book?.shelves))
  const [finished, finish] = useState(!!book?.finished)
  const [pinned, pin] = useState(!!book?.pinned)
  if (!book) return <h2>This book was removed.</h2>
  const full = data.books.filter((b) => b.id !== id && b.pinned && !b.finished).length >= deskPlaces
  return (
    <form
      className="stack organize-book"
      onSubmit={(e) => {
        e.preventDefault()
        const fields = new FormData(e.currentTarget)
        const title = String(fields.get('title')).trim()
        const author = String(fields.get('author')).trim()
        const pending = cleanShelf(String(fields.get('pending') ?? ''))
        const into = listShelves(data.books).names.find((s) => s.key === shelfKey(pending))?.name
        const shelves = shelfNames([...names, into ?? pending])
        if (!title) return
        write((d) => ({
          ...d,
          books: d.books.map((b) =>
            b.id === id ? { ...b, title, author, shelves, finished, pinned: pinned && !finished } : b,
          ),
        }))
        show(null)
        afterSave(store, () => toast('Book details saved'))
      }}
    >
      <h2>Book details</h2>
      <div className="row book-metadata">
        <BookCover book={book} />
        <div className="grow stack">
          <label>
            Title
            <input name="title" defaultValue={book.title} required pattern=".*\S.*" />
          </label>
          <label>
            Author
            <input name="author" defaultValue={book.author} />
          </label>
        </div>
      </div>
      <ShelfInput names={names} onChange={setNames} />
      <div className="organize-options">
        <label>
          <Pin size={16} />
          <span className="grow">
            Keep on Desk
            <small>
              {full && !pinned ? 'Unpin a book to make room.' : 'Reserve one of three reading spots.'}
            </small>
          </span>
          <input
            type="checkbox"
            checked={pinned && !finished}
            disabled={finished || (full && !pinned)}
            onChange={(e) => pin(e.target.checked)}
          />
        </label>
        <label>
          <BookOpenCheck size={16} />
          <span className="grow">
            Finished
            <small>Hide from Desk and keep my reading position.</small>
          </span>
          <input type="checkbox" checked={finished} onChange={(e) => finish(e.target.checked)} />
        </label>
      </div>
      <div className="modal-actions">
        <button className="btn" type="button" onClick={() => show(null)}>
          Cancel
        </button>
        <button className="btn primary">Save</button>
      </div>
    </form>
  )
}

function toggle(ids: Set<string>, items: Book[], add: boolean) {
  const next = new Set(ids)
  for (const b of items) {
    if (add) next.add(b.id)
    else next.delete(b.id)
  }
  return next
}
const size = 60
export function ShelfForm({ previous, onSave }: { previous: string; onSave: (key: string) => void }) {
  const { data, write, show, toast, store } = useWorkspace()
  const [name, setName] = useState(previous)
  const [term, search] = useState('')
  const [page, jump] = useState(0)
  const [selected, setSelected] = useState(
    () => new Set(data.books.filter((b) => previous && shelved(b, shelfKey(previous))).map((b) => b.id)),
  )
  const key = shelfKey(name)
  const collision = !!key && key !== shelfKey(previous) && data.books.some((b) => shelved(b, key))
  const query = term.toLowerCase().trim()
  const matches = data.books.filter((b) => bookMatches(b, query))
  const all = matches.length > 0 && matches.every((b) => selected.has(b.id))
  function apply(value: string) {
    write((d) => ({ ...d, books: saveShelf(d.books, previous, value, selected) }))
    show(null)
    onSave(shelfKey(value))
    afterSave(store, () =>
      toast(!value ? 'Shelf removed. All books kept.' : previous ? 'Shelf saved' : 'Shelf created'),
    )
  }
  return (
    <form
      className="stack edit-shelf"
      onSubmit={(e) => {
        e.preventDefault()
        if (!collision && key && selected.size) apply(name)
      }}
    >
      <h2>{previous ? 'Edit shelf' : 'New shelf'}</h2>
      <label className="shelf-name">
        Shelf name
        <input
          required
          placeholder="e.g. Coastal ecology"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={collision}
        />
      </label>
      {collision && <small role="alert">This shelf already exists. Choose another name.</small>}
      {Array.from(name.trim()).length > 60 && <small>Only the first 60 characters are kept.</small>}
      <label className="row field-search">
        <Search size={16} />
        <input
          placeholder="Find books to include"
          aria-label="Find books to include"
          value={term}
          onChange={(e) => {
            search(e.target.value)
            jump(0)
          }}
        />
      </label>
      <div className="between">
        <span role="status">{selected.size} selected</span>
        {matches.length > 0 && (
          <button
            type="button"
            className="inline-action"
            onClick={() => setSelected(toggle(selected, matches, !all))}
          >
            {all ? 'Deselect' : 'Select'} {query ? matches.length + ' matching' : 'all'}
          </button>
        )}
      </div>
      <PageButtons
        label="shelf books"
        page={page}
        total={Math.ceil(matches.length / size)}
        jump={jump}
      />
      <div
        className="shelf-options"
        key={query + '/' + page}
        role="group"
        aria-label="Books on this shelf"
      >
        {matches.slice(page * size, (page + 1) * size).map((book) => (
          <label key={book.id}>
            <input
              type="checkbox"
              checked={selected.has(book.id)}
              onChange={(e) => setSelected(toggle(selected, [book], e.target.checked))}
            />
            <BookCover book={book} />
            <span className="grow">
              {book.title}{' '}
              <small>{[book.author, book.format.toUpperCase()].filter(Boolean).join(' · ')}</small>
            </span>
          </label>
        ))}
        {!matches.length && <p className="muted">No matching books</p>}
      </div>
      <p className="muted row">
        <Library size={15} /> A book can belong to several shelves.
      </p>
      <div className="modal-actions wrap">
        {previous && (
          <button
            type="button"
            className="inline-action remove-shelf"
            onClick={() =>
              show({
                kind: 'confirm',
                title: 'Remove “' + previous + '”?',
                description:
                  'All books, notes and cards will stay in your library. Only the shelf will go away.',
                label: 'Remove shelf',
                action: () => apply(''),
              })
            }
          >
            Remove shelf
          </button>
        )}
        <button className="btn" type="button" onClick={() => show(null)}>
          Cancel
        </button>
        <button className="btn primary" disabled={!key || !selected.size || collision}>
          <Check size={15} />
          {previous ? 'Save shelf' : 'Create shelf'}
        </button>
      </div>
    </form>
  )
}
