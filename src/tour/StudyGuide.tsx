import { isMain } from '../zettel/branches'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { hasExamples } from '../seed'
import { pendingChecks } from '../lab/records'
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
  X,
} from 'lucide-react'
import { useWorkspace } from '../context'
import { NoteSelect } from '../NoteSelect'
import { editable } from '../utils'
import { modes, practiceFor } from './run'
import { useGuide } from './useGuide'
import { NextStudy } from './NextStudy'
import './tour.css'

const entries = [
  {
    name: 'Desk',
    icon: Layers,
    headline: 'Test your recall',
    body: 'Think of an answer, then flip the flashcard to check. Your review schedule stays unchanged.',
  },
  {
    name: 'Connections',
    icon: Waypoints,
    headline: 'Rebuild the map',
    body: 'Follow a branch, then hide the linked ideas and recall them from memory.',
  },
  {
    name: 'Flow',
    icon: Moon,
    headline: 'Explain it to a friend',
    body: 'Read the note once and hide it. Write your explanation, check it and revise.',
  },
  {
    name: 'Studio',
    icon: PanelsTopLeft,
    headline: 'Weigh the evidence',
    body: 'Sort the evidence around a question. Hide the sources and write your answer.',
  },
] as const

export default function StudyGuide() {
  const { data, active, go, edit, show } = useWorkspace()
  const pending = pendingChecks(data.comparison, Date.now())
  const { note: n, book, visited, linked, board, choose, start } = useGuide()
  const playable = n && practiceFor(data, n.id).length
  const cue = {
    desk: playable
      ? playable + (playable === 1 ? ' flashcard' : ' flashcards') + ' · Ungraded practice'
      : 'Create your first flashcard',
    atlas: linked ? linked + (linked === 1 ? ' connected idea' : ' connected ideas') : 'Create a branch',
    flow: 'Write, check and revise',
    studio: board?.title ?? 'Start a research board',
  }
  useStudyKeys(active, (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || editable(e.target)) return
    if (e.key === 'Escape') {
      e.preventDefault()
      go('desk')
    } else if (/^[1-4]$/.test(e.key)) {
      e.preventDefault()
      start(modes[Number(e.key) - 1])
    }
  })
  return (
    <div className="page tour">
      <header className="tour-heading">
        <h1>Study guide</h1>
        <button
          className="inline-action exit-guide"
          title="Return to everyday Desk (Esc)"
          aria-keyshortcuts="Escape"
          onClick={() => go('desk')}
        >
          <X size={15} /> Exit guide
        </button>
        {pending > 0 && (
          <button className="btn due-check" onClick={() => go('compare')}>
            <FlaskConical size={16} />
            {pending} {pending === 1 ? 'check' : 'checks'} available <ArrowRight size={14} />
          </button>
        )}
      </header>

      <NextStudy />
      <h2 className="tour-divider">Practice with one main note</h2>
      {n ? (
        <section className="tour-choice" aria-label="Starting material">
          <div className="tour-choice-title">
            <FileText size={18} />
            <strong>Starting main note</strong>
          </div>
          <NoteSelect
            label="Starting main note"
            items={data.notes.filter(isMain)}
            value={n}
            choose={choose}
          />
          <button className="inline-action" onClick={() => start('read')}>
            <BookOpen size={16} />
            {book ? 'Read source' : 'Read note'} <ArrowRight size={14} />
          </button>
        </section>
      ) : (
        <section className="tour-empty between wrap">
          <p>Start with one main note. You can add the example library in Settings.</p>
          <div className="row wrap">
            <button className="btn" onClick={() => show({ kind: 'settings', section: 'examples' })}>
              Library settings
            </button>
            <button className="btn primary" onClick={() => edit()}>
              Create main note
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
              ? 'Create a question from this note, then try it in ungraded practice.'
              : n && mode === 'atlas' && !linked
                ? 'Branch from a main note or link two main notes. Explain why the two ideas belong together.'
                : n && mode === 'studio' && !board
                  ? 'Start a board with this note. Add another perspective before writing your answer.'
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
                <p className="tour-description">{help}</p>
                <p className="tour-cue">{n ? cue[mode] : 'Add a main note to begin'}</p>
                <button
                  className="inline-action"
                  disabled={!n}
                  onClick={() => start(mode)}
                  aria-label={n && mode === 'studio' && !board ? 'Add to Studio' : 'Open ' + name}
                >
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
        <button className="inline-action" onClick={() => show({ kind: 'guide' })}>
          <Route size={16} /> Ten-minute guide
        </button>
        {!pending && (
          <button className="inline-action" onClick={() => go('compare')}>
            <FlaskConical size={16} />
            {data.comparison ? 'Your comparison' : 'Compare over two weeks'}
            <ArrowRight size={14} />
          </button>
        )}
        <button className="inline-action" onClick={() => show({ kind: 'science' })}>
          <Lightbulb size={16} /> Learning science <ArrowRight size={14} />
        </button>
      </footer>
      {hasExamples(data) && (
        <div className="tour-examples">
          Initial reading progress and note dates are examples.{' '}
          <button
            className="inline-action"
            onClick={() => show({ kind: 'settings', section: 'examples' })}
          >
            Manage examples <ArrowRight size={14} />
          </button>
        </div>
      )}
    </div>
  )
}
