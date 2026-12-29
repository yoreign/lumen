import { useEffect, useEffectEvent, useState } from 'react'
import { BookOpen, FileText } from 'lucide-react'
import type { Flashcard, Grade, ReviewProps } from './types'
import { editable } from '../utils'
import './shared.css'

export const ratings: { grade: Grade; title: string; description: string }[] = [
  { grade: 1, title: 'Again', description: 'Missed or needed the answer' },
  { grade: 2, title: 'Hard', description: 'Correct with substantial effort' },
  { grade: 3, title: 'Good', description: 'Correct with normal effort' },
  { grade: 4, title: 'Easy', description: 'Correct with little effort' },
]

export function useClock() {
  const [, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const id = window.setInterval(tick, 10_000)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('focus', tick)
    }
  }, [])
  return Date.now()
}

export function useMotions(active: boolean, handle: (key: string) => void | boolean) {
  const invoke = useEffectEvent(handle)
  useEffect(() => {
    if (!active) return
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || editable(event.target)) return
      const key = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && (key !== 'z' || event.shiftKey)) return
      if (event.repeat && [' ', 'enter'].includes(key)) {
        event.preventDefault()
        return
      }
      if (event.repeat && !['j', 'k', 'arrowup', 'arrowdown'].includes(key)) return
      if (
        (key === ' ' || key === 'enter') &&
        event.target instanceof HTMLElement &&
        event.target.closest('button, a, summary')
      )
        return
      if (invoke(key)) event.preventDefault()
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [active])
}

type ReferenceProps = Pick<ReviewProps, 'books' | 'notes' | 'openSource' | 'openNote'> & {
  card: Flashcard
}

export function References({ card, books, notes, openNote, openSource }: ReferenceProps) {
  const source = card.source
  const book = books.find((item) => item.id === source?.bookId)
  const note = notes.find((item) => item.id === card.noteId)
  if (!source && !note) return null
  return (
    <div className="lc-references">
      {note && (
        <button type="button" title={note.title} onClick={() => openNote(note.id)}>
          <FileText size={15} />
          <span>{note.title || 'Untitled note'}</span>
        </button>
      )}
      {source && !book && (
        <details>
          <summary>Saved passage · book removed</summary>
          <blockquote>{source.quote}</blockquote>
        </details>
      )}
      {source && book && (
        <button type="button" title={source.quote} onClick={() => openSource(source)}>
          <BookOpen size={15} />
          <span>{book.title}</span>
          <small>
            {book.format === 'pdf' ? 'p.' : '§'} {source.page}
          </small>
        </button>
      )}
    </div>
  )
}

export function RatingCounts({ grades }: { grades: Grade[] }) {
  return (
    <div className="lc-counts">
      {ratings.map(({ grade, title }) => (
        <div key={grade} className={'lc-grade-' + grade}>
          <strong>{grades.filter((value) => value === grade).length}</strong>
          <span>{title}</span>
        </div>
      ))}
    </div>
  )
}
