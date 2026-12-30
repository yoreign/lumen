import { useState } from 'react'
import { ChevronRight, Layers, Link2, Plus, Unlink, X } from 'lucide-react'
import { useWorkspace } from '../context'
import type { Note } from '../types'
import { Paged } from '../Paged'
import { canPractice } from '../recall/scheduler'
import { saveNote } from '../versions'
import { entryForSource } from './references'
import { isMain } from './branches'

export function RelatedFlashcards({ note }: { note: Note }) {
  const { data, card, write, review } = useWorkspace()
  const [choosing, choose] = useState(false)
  const [query, search] = useState('')
  const ids = new Set(note.cardIds)
  const linked = (c: (typeof data.cards)[number]) =>
    c.noteId === note.id ||
    ids.has(c.id) ||
    (note.role === 'reference' && entryForSource(data, c.source)?.id === note.id)
  const cards = data.cards.filter(linked)
  const options = choosing
    ? data.cards.filter(
        (c) =>
          !linked(c) && [c.front, c.deck].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
      )
    : []
  const playable = cards.filter((c) => canPractice(c))
  function set(id: string, on: boolean) {
    if (on) ids.add(id)
    else ids.delete(id)
    write((d) => saveNote(d, note, { ...note, cardIds: [...ids], updated: Date.now() }))
    choose(false)
    search('')
  }
  if (!cards.length && (!isMain(note) || !data.cards.length)) return null
  return (
    <>
      <div className="between wrap">
        <h3>Flashcards · {cards.length}</h3>
        <div className="row wrap">
          {isMain(note) && data.cards.length > cards.length && (
            <button className="inline-action" aria-expanded={choosing} onClick={() => choose(!choosing)}>
              {choosing ? <X size={15} /> : <Link2 size={15} />}
              {choosing ? 'Cancel' : 'Link flashcard'}
            </button>
          )}
          {playable.length > 0 && (
            <button
              className="inline-action"
              onClick={() => review({ ids: playable.map((c) => c.id), practice: true })}
            >
              Practice <ChevronRight size={15} />
            </button>
          )}
        </div>
      </div>
      {choosing && (
        <div className="link-picker">
          <input
            type="search"
            autoFocus
            aria-label="Find a flashcard"
            placeholder="Search fronts and decks…"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !query) choose(false)
            }}
          />
          {options.slice(0, 12).map((c) => (
            <button key={c.id} onClick={() => set(c.id, true)}>
              <Plus size={14} />
              {c.front || c.deck}
            </button>
          ))}
          {!options.length && <span role="status">No other flashcards match.</span>}
        </div>
      )}
      <Paged label="flashcards for this note" items={cards}>
        {(c) => (
          <div key={c.id} className="row">
            <button className="related-line grow" onClick={() => card(c)}>
              <Layers size={16} />
              {c.front || c.deck}
            </button>
            {ids.has(c.id) && (
              <button
                className="icon-btn"
                aria-label={'Unlink flashcard ' + c.front}
                onClick={() => set(c.id, false)}
              >
                <Unlink size={14} />
              </button>
            )}
          </div>
        )}
      </Paged>
    </>
  )
}
