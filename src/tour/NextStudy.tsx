import { ArrowRight, BookOpen, FilePenLine, Map as MapIcon, Route, Upload } from 'lucide-react'
import { useWorkspace } from '../context'
import { exampleFirstNote, exampleTitle, exampleTrainId } from '../maps/example'
import { openExample, useHomeMap } from '../maps/home'
import { mapLabel } from '../maps/workspace'
import { useTour } from './run'
import './nextStudy.css'

export function NextStudy() {
  const w = useWorkspace()
  const { board, sample } = useHomeMap()
  const { follow } = useTour()
  const first = sample && w.data.notes.find((n) => n.id === exampleFirstNote)
  const passage = first && first.source
  const hasBook = w.data.books.length > 0
  const hidden = board?.hidden
  function begin() {
    if (board) {
      if (hidden) return w.go('studio', board.id)
      follow({ board: board.id })
      return w.go('maps', board.id)
    }
    if (passage) {
      follow({ board: exampleTrainId, book: passage.bookId, note: exampleFirstNote })
      return w.openSource(passage, 'preview')
    }
    if (hasBook) w.go('library')
    else w.show({ kind: 'import' })
  }
  function skip() {
    if (board) return w.go('studio', board.id)
    if (sample) {
      follow({ board: exampleTrainId })
      return openExample(w)
    }
    w.go('maps')
  }
  return (
    <section className="next-study" aria-label="From reading to writing">
      <div className="eyebrow">
        <Route size={16} />
        {board
          ? hidden
            ? 'Writing from memory'
            : mapLabel(board.structure.kind)
          : sample
            ? 'Guided example'
            : 'From reading to writing'}
      </div>
      <h2>{board?.title ?? (sample ? exampleTitle : 'Start with a passage')}</h2>
      <p>
        {hidden
          ? 'Continue your answer with the sources still hidden.'
          : board
            ? 'Follow the outline, try explaining a connection in Flow, then write from the same map in Studio.'
            : sample
              ? 'Read a passage in The Art of Memory. Follow six linked ideas into a map and write your own answer.'
              : 'Highlight a sentence to save it in the book’s reference note. You can create a flashcard, explain the idea in a main note or flag the passage for your Inbox.'}
      </p>
      <div className="row wrap">
        <button className="btn" onClick={begin}>
          {board ? (
            hidden ? (
              <FilePenLine size={16} />
            ) : (
              <MapIcon size={16} />
            )
          ) : passage || hasBook ? (
            <BookOpen size={16} />
          ) : (
            <Upload size={16} />
          )}
          {board
            ? hidden
              ? 'Resume in Studio'
              : 'Open map'
            : passage
              ? 'Read the passage'
              : hasBook
                ? 'Choose a book'
                : 'Import PDF or EPUB'}
        </button>
        {!hidden && (
          <button className="inline-action" onClick={skip}>
            {board
              ? board.draft.trim()
                ? 'Continue in Studio'
                : 'Write in Studio'
              : sample
                ? 'Add sample structure note'
                : 'Explore maps'}{' '}
            <ArrowRight size={15} />
          </button>
        )}
      </div>
    </section>
  )
}
