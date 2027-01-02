import { passagePlace } from '../passages'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { useEffect, useState } from 'react'
import { BookOpen, FileText } from 'lucide-react'
import type { Flashcard, Grade, ReviewProps } from './types'
import { editable } from '../utils'
import { noteLabel, roleNames, roleOf } from '../zettel/roles'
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
  useStudyKeys(active, (event) => {
    if (event.altKey || editable(event.target)) return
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
    if (handle(key)) event.preventDefault()
  })
}

type ReferenceProps = Pick<ReviewProps, 'books' | 'notes' | 'openSource' | 'openNote'> & {
  card: Flashcard
}

export function References({ card, books, notes, openNote, openSource }: ReferenceProps) {
  const source = card.source
  const book = books.find((item) => item.id === source?.bookId)
  const note = notes.find((item) => item.id === card.noteId)
  const label = note && noteLabel(note, books)
  if (!source && !note) return null
  return (
    <div className="lc-references">
      {note && (
        <button
          type="button"
          title={label}
          aria-description={roleNames[roleOf(note)]}
          onClick={() => openNote(note.id)}
        >
          <FileText size={15} />
          <span>
            <small aria-hidden>{roleNames[roleOf(note)]} · </small>
            {label || 'Untitled note'}
          </span>
        </button>
      )}
      {source && !book && (
        <details>
          <summary>Saved passage · book removed</summary>
          <blockquote>{source.quote}</blockquote>
        </details>
      )}
      {source && book && (
        <button
          type="button"
          title={source.quote}
          aria-description={source.entryId ? 'Reference entry' : 'Source passage'}
          onClick={() => openSource(source)}
        >
          <BookOpen size={15} />
          <span>{book.title}</span>
          <small>{passagePlace(source, book.format, 'short')}</small>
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
