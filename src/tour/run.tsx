import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { canIllustrate } from '../maps/example'
import { openExample } from '../maps/home'
import { getBoard } from '../studio/boards'
import { mapped } from '../maps/workspace'
import { useWorkspace } from '../context'
import { indexIdeas } from '../links'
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
    const step = value.step === 'read' || modes.includes(value.step) ? value.step : undefined
    return { id: value.id, step, visited: modes.filter((name) => value.visited.includes(name)) }
  } catch {
    return blank
  }
}
type Path = { board: string; note?: string; book?: string }
const Trial = createContext<{
  run: Walk
  update: (run: Walk) => void
  path?: Path
  follow: (p?: Path) => void
}>(null!)
export const useTour = () => useContext(Trial)

export function TourProvider({ children }: { children: ReactNode }) {
  const [run, update] = useState(initial)
  // Guidance for a live map belongs to this visit only. Reopening a book or
  // using a different map later should not re-enable the walkthrough.
  const [path, follow] = useState<Path>()
  // Keep only a note ID, current step and the modes opened in this tab. No answer text,
  // bookmarks or review grades need to be copied to the walkthrough.
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(run))
    } catch {
      /* private tab */
    }
  }, [run])
  return <Trial.Provider value={{ run, update, path, follow }}>{children}</Trial.Provider>
}

export function practiceFor(data: Library, id: string) {
  return data.cards
    .filter((c) => c.noteId === id && canPractice(c))
    .slice(0, 3)
    .map((c) => c.id)
}

const clues = {
  desk: 'Press Space to try a question. Your schedule stays unchanged.',
  atlas: 'Press Q to recall linked ideas. Press I to hide part of the map on a flashcard.',
  flow: 'Read the note, then hide it and explain it in your own words.',
  studio: 'Move a note between columns. Hide sources and answer the question.',
  read: 'Read the passage once. Press S to select text or M to write in the margin.',
}

// Only point to a prepared example while its actual source, note and
// destination still exist. A learner who makes a different note leaves
// the example and can place it on any map.
function PathTip({ path }: { path: Path }) {
  const w = useWorkspace()
  const { follow } = useTour()
  const { data, page, id, active } = w
  const board = getBoard(data, path.board)
  const sample = !board && !!path.note && canIllustrate(data)
  const reading = sample && page === 'reader' && id === path.book
  const note = sample && page === 'notes' && id === path.note
  const current =
    mapped(board) && board.id === id && (page === 'maps' || page === 'studio' || page === 'bridge')
  const visible = reading || note || current
  useEffect(() => {
    if (active && !visible) follow()
  }, [visible, active, follow])
  if (!visible) return null
  const text = reading
    ? 'Select a line with s. Press Shift+H to highlight, u to underline or m to comment. Press ? for shortcuts.'
    : note
      ? 'Compare the reader’s idea with the quote. Try it alongside five other notes.'
      : board?.hidden
        ? 'Write from memory, then check your answer against the sources.'
        : page === 'studio'
          ? 'Use the outline to draft an answer. Check the sources before publishing.'
          : page === 'bridge'
            ? 'Explain the connection, compare both notes, then press W to write in Studio.'
            : board && mapped(board) && board.structure.steps.length < 2
              ? 'Add a second idea, then choose Think to compare the pair in Flow.'
              : 'Move with J and K. Press F to connect two ideas in Flow or W to write in Studio.'
  return (
    <aside className="tour-ribbon path-tip" aria-label="Study guide tip">
      <button className="tour-back" title="Back to study guide (G T)" onClick={() => w.go('tour')}>
        <ArrowLeft size={15} /> Guide
      </button>
      <span>{text}</span>
      {reading && path.note && (
        <button className="tour-next" onClick={() => w.openNote(path.note!)}>
          See linked main note <ArrowRight size={15} />
        </button>
      )}
      {note && (
        <button className="tour-next" onClick={() => openExample(w)}>
          Add sample structure note <ArrowRight size={15} />
        </button>
      )}
      <button className="icon-btn" aria-label="Hide study guide tip" onClick={() => follow()}>
        <X size={15} />
      </button>
    </aside>
  )
}

export function TourRibbon() {
  const { page, active, data, go, guidePractice } = useWorkspace()
  const { run, update, path } = useTour()
  const { id, step, visited } = run
  const note = step && data.notes.find((n) => n.id === id)
  const matched =
    step &&
    (step === page ||
      (step === 'desk' && page === 'review' && !!guidePractice) ||
      (step === 'read' && (page === 'reader' || page === 'notes')))
  useEffect(() => {
    if (!step || !active) return
    if (!matched || !note) update({ ...run, step: undefined })
    else if (step !== 'read' && !visited.includes(step)) update({ ...run, visited: [...visited, step] })
  }, [run, active, matched, note, step, visited, update])
  if (path) return <PathTip path={path} />
  if (!step || !note || !matched) return null
  const clue =
    page === 'review'
      ? 'Try an answer, reveal with Space and choose 1–4.'
      : page === 'notes'
        ? 'Read the idea and inspect its links, then return to the guide.'
        : page === 'desk' && !guidePractice?.count
          ? 'Make a question to review with this note.'
          : step === 'atlas' && !indexIdeas(data.notes).adjacent.get(note.id)?.size
            ? 'Use B to add a branch, then try Q to recall it.'
            : clues[step]
  return (
    <aside className="tour-ribbon" aria-label="Study guide tip">
      <button className="tour-back" title="Back to study guide (G T)" onClick={() => go('tour')}>
        <ArrowLeft size={15} /> Guide
      </button>
      <span>{clue}</span>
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
