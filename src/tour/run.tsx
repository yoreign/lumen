import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, Layers, X } from 'lucide-react'
import { useWorkspace, noteCard } from '../context'
import { indexNotes } from '../links'
import { canPractice } from '../recall/scheduler'
import type { Library } from '../types'
import './ribbon.css'

export const modes = ['desk', 'atlas', 'flow', 'studio'] as const
type Mode = (typeof modes)[number]
export type Step = Mode | 'read'
type Walk = { id: string; visited: Mode[]; step?: Step }

const key = 'lumen-tour-v1'
function initial(): Walk {
  const blank = { id: '', visited: [] }
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (typeof value?.id !== 'string' || !Array.isArray(value.visited)) return blank
    return { id: value.id, visited: modes.filter((name) => value.visited.includes(name)) }
  } catch {
    return blank
  }
}
const Trial = createContext<{ run: Walk; update: (run: Walk) => void }>(null!)
export const useTour = () => useContext(Trial)

export function TourProvider({ children }: { children: ReactNode }) {
  const [run, update] = useState(initial)
  // Keep only a note ID and the modes opened in this tab. No answer text,
  // bookmarks or review grades need to be copied to the walkthrough.
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify({ id: run.id, visited: run.visited }))
    } catch {
      /* private tab */
    }
  }, [run.id, run.visited])
  return <Trial.Provider value={{ run, update }}>{children}</Trial.Provider>
}

export function practiceFor(data: Library, id: string) {
  return data.cards
    .filter((c) => c.noteId === id && canPractice(c))
    .slice(0, 3)
    .map((c) => c.id)
}

const clues = {
  desk: 'Try a question without changing the schedule.',
  atlas: 'Press Q to recall linked ideas. Press I to hide part of the map on a card.',
  flow: 'Read the note, then hide it and explain it in your own words.',
  studio: 'Move a note between columns. Hide sources and answer the question.',
  read: 'Read the passage once. Press S to select text or M to write in the margin.',
}

export function TourRibbon() {
  const { page, active, data, go, card, review } = useWorkspace()
  const { run, update } = useTour()
  const { id, step, visited } = run
  const note = step && data.notes.find((n) => n.id === id)
  const matched =
    step &&
    (step === page ||
      (step === 'desk' && page === 'review') ||
      (step === 'read' && (page === 'reader' || page === 'notes')))
  useEffect(() => {
    if (!step || !active) return
    if (!matched || !note) update({ ...run, step: undefined })
    else if (step !== 'read' && !visited.includes(step)) update({ ...run, visited: [...visited, step] })
  }, [run, active, matched, note, step, visited, update])
  if (!step || !note || !matched) return null
  const ids = page === 'desk' ? practiceFor(data, id) : []
  const clue =
    page === 'review'
      ? 'Try an answer, reveal with Space and choose 1–4.'
      : page === 'notes'
        ? 'Read the idea and inspect its links, then return to the guide.'
        : page === 'desk' && !ids.length
          ? 'Make a question to review with this note.'
          : step === 'atlas' && !indexNotes(data.notes).adjacent.get(note.id)?.size
            ? 'Use B to add a branch, then try Q to recall it.'
            : clues[step]
  return (
    <aside className="tour-ribbon" aria-label="Study guide tip">
      <button className="tour-back" title="Back to study guide (G T)" onClick={() => go('tour')}>
        <ArrowLeft size={15} /> Guide
      </button>
      <span>{clue}</span>
      {page === 'desk' && (
        <button
          className="btn small-btn"
          title={note.title}
          onClick={() => (ids.length ? review({ practice: true, ids }) : card(noteCard(note)))}
        >
          <Layers size={15} />
          {ids.length ? 'Try practice' : 'Make a card'}
        </button>
      )}
      <button
        className="icon-btn"
        aria-label="Hide study guide tip"
        onClick={() => update({ ...run, step: undefined })}
      >
        <X size={15} />
      </button>
    </aside>
  )
}
