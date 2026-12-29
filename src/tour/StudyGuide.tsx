import { hasExamples } from '../seed'
import { pendingChecks } from '../lab/records'
import { useEffect } from 'react'
import {
  ArrowRight,
  FlaskConical,
  BookOpen,
  Check,
  FileText,
  Layers,
  Lightbulb,
  Moon,
  PanelsTopLeft,
  Route,
  Waypoints,
} from 'lucide-react'
import { useWorkspace } from '../context'
import { indexNotes } from '../links'
import { NoteSelect } from '../NoteSelect'
import { editable } from '../utils'
import { modes, practiceFor, useTour, type Step } from './run'
import './tour.css'

const entries = [
  {
    name: 'Desk',
    icon: Layers,
    headline: 'Test your recall',
    body: 'Try a card from this note. Think of the answer, reveal it and rate the attempt in ungraded practice.',
  },
  {
    name: 'Atlas',
    icon: Waypoints,
    headline: 'Rebuild the map',
    body: 'Trace one connection, then hide the neighboring ideas. Reconstruct as many as you can from memory.',
  },
  {
    name: 'Flow',
    icon: Moon,
    headline: 'Explain it to a friend',
    body: 'Read the note once, hide it and explain the idea in your own words. Compare and revise your answer.',
  },
  {
    name: 'Studio',
    icon: PanelsTopLeft,
    headline: 'Weigh the evidence',
    body: 'Sort the evidence around a question. Hide your sources and write a short answer before checking it.',
  },
] as const

export default function StudyGuide() {
  const { data, active, go, openNote, openSource, edit, show } = useWorkspace()
  const pending = pendingChecks(data.comparison, Date.now())
  const { run, update } = useTour()
  const { byId, adjacent } = indexNotes(data.notes)
  const n = byId.get(run.id) ?? byId.get('idea-0') ?? data.notes[0]
  const book = n?.source && data.books.find((b) => b.id === n.source?.bookId)
  const visited = n?.id === run.id ? run.visited : []
  const playable = n && practiceFor(data, n.id).length
  const linked = n && !!adjacent.get(n.id)?.size
  const board = n && data.boards?.find((b) => b.items.some((item) => item.noteId === n.id))
  function start(step: Step) {
    if (!n) return
    update({ id: n.id, step, visited })
    if (step === 'read') return book && n.source ? openSource(n.source) : openNote(n.id)
    if (step === 'studio') {
      if (!board) return show({ kind: 'pin', material: { noteId: n.id } })
      return go('studio', board.id)
    }
    if (step === 'desk') return go('desk')
    go(step, n.id)
  }
  useEffect(() => {
    if (!active) return
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        e.isComposing ||
        editable(e.target)
      )
        return
      if (/^[1-4]$/.test(e.key)) {
        e.preventDefault()
        start(modes[Number(e.key) - 1])
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <div className="page tour">
      <header className="between wrap">
        <div>
          <h1>Study guide</h1>
          <p>Try one idea in four modes, in any order.</p>
          {hasExamples(data) && (
            <div className="tour-examples">
              Initial reading progress and note dates are examples.{' '}
              <button className="inline-action" onClick={() => show({ kind: 'settings' })}>
                Manage examples <ArrowRight size={14} />
              </button>
            </div>
          )}
        </div>
        <button className="btn" onClick={() => show({ kind: 'guide' })}>
          <Route size={16} /> Ten-minute guide
        </button>
      </header>

      {n ? (
        <section className="tour-choice" aria-label="Starting material">
          <div className="tour-choice-title">
            <FileText size={18} />
            <strong>Starting note</strong>
          </div>
          <NoteSelect
            label="Starting note"
            items={data.notes}
            value={n}
            choose={(id) => update({ id, visited: [] })}
          />
          <button className="inline-action" onClick={() => start('read')}>
            <BookOpen size={16} />
            {book ? 'Read source' : 'Read note'} <ArrowRight size={14} />
          </button>
        </section>
      ) : (
        <section className="tour-empty between wrap">
          <p>Start with one note. You can add the example library in Settings.</p>
          <div className="row wrap">
            <button className="btn" onClick={() => show({ kind: 'settings' })}>
              Library settings
            </button>
            <button className="btn primary" onClick={() => edit()}>
              Create a note
            </button>
          </div>
        </section>
      )}

      <section className="tour-tiles" aria-label="Four study modes">
        {entries.map(({ name, headline, body, icon: Icon }, i) => {
          const mode = modes[i]
          const tried = visited.includes(mode)
          const help =
            n && mode === 'desk' && !playable
              ? 'Create a question from your starting note, then rehearse it before your next scheduled review.'
              : n && mode === 'atlas' && !linked
                ? 'Create a branch or connect an existing note. Then explain why those two ideas belong together.'
                : n && mode === 'studio' && !board
                  ? 'Add this note to a board. Collect a second perspective, then hide the sources to write your answer.'
                  : body
          return (
            <article className={'tour-tile tour-' + mode} key={mode}>
              <div className="tour-art" aria-hidden="true" />
              <div className="tour-copy">
                <div className="between">
                  <div className="eyebrow">
                    <Icon size={16} />
                    {name}
                  </div>
                  {tried ? (
                    <span className="tour-checked">
                      <Check size={14} /> Opened
                    </span>
                  ) : (
                    <kbd aria-hidden="true">{i + 1}</kbd>
                  )}
                </div>
                <h2>{headline}</h2>
                <p>{help}</p>
                <button className="inline-action" disabled={!n} onClick={() => start(mode)}>
                  {n && mode === 'studio' && !board ? 'Add to Studio' : 'Open ' + name}
                  <ArrowRight size={15} />
                </button>
              </div>
            </article>
          )
        })}
      </section>
      <footer className="between wrap">
        <span>
          {n && (
            <>
              <strong>{visited.length} of 4</strong> opened in this tab ·{' '}
            </>
          )}
          Return with <kbd>G</kbd> <kbd>T</kbd>
        </span>
        <button className="inline-action" onClick={() => go('compare')}>
          <FlaskConical size={16} />{' '}
          {pending
            ? pending + ' check' + (pending === 1 ? '' : 's') + ' available'
            : data.comparison
              ? 'Your comparison'
              : 'Compare over two weeks'}{' '}
          <ArrowRight size={14} />
        </button>
        <button className="inline-action" onClick={() => show({ kind: 'science' })}>
          <Lightbulb size={16} /> Learning science <ArrowRight size={14} />
        </button>
      </footer>
    </div>
  )
}
