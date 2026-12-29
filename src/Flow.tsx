import { modifierKey } from './utils'
import { useMemo, useEffect, useState, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronsUpDown,
  FileText,
  Layers,
  Link2,
  Moon,
  NotebookPen,
  Play,
  Shuffle,
  Waypoints,
  X,
} from 'lucide-react'
import { byDate, useWorkspace, noteCard } from './context'
import { related, normalize } from './links'
import { canPractice } from './recall/scheduler'
import { Body } from './Notes'
import { editable, uid } from './utils'
import type { Note, Library } from './types'
import './flow.css'

const steps = ['Read', 'Recall', 'Check', 'Connect']
type Session = NonNullable<Library['flow']>
export default function Flow() {
  const { data, write, active, edit, openNote, openSource, card, go, id, review, show, now } =
    useWorkspace()
  const session = data.flow
  const items = useMemo(() => data.notes.slice().sort(byDate), [data.notes])
  const [selected, setSelected] = useState(id || items[0]?.id)
  const [selecting, setSelecting] = useState(false)
  const [error, setError] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  const step = session?.step ?? -1
  const current =
    items.find((n) => n.id === session?.noteId) ?? items.find((n) => n.id === selected) ?? items[0]
  const result = items.find((n) => n.id === session?.resultId)
  const cue = useMemo(
    () => data.cards.find((c) => c.noteId === current?.id && canPractice(c, now)),
    [data.cards, current, now],
  )
  const near = useMemo(() => (current ? related(current, items) : []), [current, items])
  const links = useMemo(
    () => [...near, ...items.filter((n) => n.id !== current?.id && !near.includes(n))],
    [items, current, near],
  )
  const other = links.find((n) => n.id === session?.link)
  const source = current?.source
  const book = data.books.find((b) => b.id === source?.bookId)
  const draft = session?.draft ?? ''
  const rationale = session?.rationale ?? ''
  const canSwitch = !!items.length && items.length > 1
  function patch(partial: Partial<Session>) {
    setError('')
    write((d) => (d.flow ? { ...d, flow: { ...d.flow, ...partial } } : d))
  }
  function start(n: Note) {
    setError('')
    setSelecting(false)
    write((d) => ({ ...d, flow: { noteId: n.id, step: 0, draft: '', started: Date.now() } }))
  }
  function reset() {
    setSelected(current?.id)
    write((d) => ({ ...d, flow: undefined }))
    setSelecting(false)
    setError('')
  }
  function cancel() {
    if ((!draft.trim() && !rationale.trim()) || step === 4) {
      reset()
      return
    }
    show({
      kind: 'confirm',
      title: 'End this session?',
      description:
        'Your unfinished response will be discarded. You can also leave Flow and return later to resume.',
      label: 'Discard draft',
      action: reset,
    })
  }
  function next() {
    if (!current) return
    if (step === -1) return start(current)
    if (step === 1 && !draft.trim()) return setError('Try writing one sentence, even if you’re unsure.')
    if (step === 2 && !draft.trim())
      return setError('Keep at least one idea in your revised explanation.')
    if (step === 3) {
      if (other && !rationale.trim())
        return setError('Explain the connection or choose “No second note”.')
      const title = 'Reflection on ' + current.title
      let label = title,
        number = 1
      const names = new Set(items.map((n) => normalize(n.title)))
      while (names.has(normalize(label))) label = title + ' (' + ++number + ')'
      const t = Date.now()
      const n: Note = {
        id: uid(),
        title: label,
        body:
          draft.trim() +
          (other ? '\n\n**Connection to [[' + other.title + ']]**\n\n' + rationale.trim() : ''),
        created: t,
        updated: t,
        tags: [...current.tags],
        links: [current.id, ...(other ? [other.id] : [])],
        source,
      }
      write((d) => ({ ...d, notes: [n, ...d.notes], flow: { ...session!, step: 4, resultId: n.id } }))
      return
    }
    if (step === 4) {
      reset()
      return
    }
    patch({ step: step + 1 })
  }
  useEffect(() => {
    panel.current?.scrollTo(0, 0)
    if (step === 1) panel.current?.querySelector('textarea')?.focus()
    else if (
      step !== 2 &&
      document.activeElement instanceof HTMLElement &&
      panel.current?.contains(document.activeElement)
    )
      document.activeElement.blur()
  }, [step])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!active || e.isComposing || e.repeat || e.altKey || !current) return
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        next()
        return
      }
      if (editable(e.target) || e.metaKey || e.ctrlKey) return
      if (step === -1 && (e.key === 'j' || e.key === 'k')) {
        e.preventDefault()
        setSelected(
          items[(items.indexOf(current) + (e.key === 'j' ? 1 : -1) + items.length) % items.length].id,
        )
      }
      if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        next()
      }
      if (e.key === 'ArrowLeft' && step > 0 && step < 4) patch({ step: step - 1 })
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const change = () => {
    const rest = items.filter((n) => n !== current)
    if (rest.length) setSelected(rest[Math.floor(Math.random() * rest.length)].id)
  }
  return (
    <div className="flow">
      <aside className="moon-scene">
        <span className="row">
          <Moon size={18} />
          Flow
        </span>
        <div className="moon-caption">
          {step === -1 ? (
            <>
              <span>Guided study</span>
              <p>
                One idea
                <br />
                at a time.
              </p>
            </>
          ) : (
            <>
              <span>{step === 4 ? 'Session complete' : 'Step ' + (step + 1) + ' of 4'}</span>
              <p>{step === 4 ? 'Well done.' : steps[step]}</p>
            </>
          )}
        </div>
      </aside>
      <div className="flow-main" ref={panel}>
        <div className="flow-sheet">
          <div className="between flow-head">
            <div className="row">
              <span className="flow-emblem">
                <Moon size={18} />
              </span>
              Focus session
            </div>
            {session ? (
              <button onClick={cancel} className="flow-exit">
                {step === 4 ? 'Finish' : 'End session'}
                <X size={15} />
              </button>
            ) : (
              <span>~5 min</span>
            )}
          </div>
          {current ? (
            <>
              <div className="step-track">
                {steps.map((s, i) => (
                  <div key={s} className={step > i ? 'done' : step === i ? 'here' : ''}>
                    <i />
                    {step > i ? <Check size={13} /> : '0' + (i + 1)} {s}
                  </div>
                ))}
              </div>
              <section className="flow-content">
                {step === -1 && (
                  <>
                    <h1>What will you remember?</h1>
                    <p>
                      Read a note, explain it from memory, then check your answer and connect it to
                      another idea.
                    </p>
                    <div className="flow-pick">
                      <div className="between">
                        <span>Starting note</span>
                        {canSwitch && (
                          <button onClick={change}>
                            <Shuffle size={15} />
                            Shuffle
                          </button>
                        )}
                      </div>
                      <button
                        className="flow-choice"
                        onClick={() => setSelecting(!selecting)}
                        aria-expanded={selecting}
                      >
                        <FileText size={19} />
                        <span className="grow truncate">{current.title}</span>
                        <ChevronsUpDown size={17} />
                      </button>
                      {selecting && (
                        <div className="flow-list">
                          {items.map((n) => (
                            <button
                              key={n.id}
                              onClick={() => {
                                setSelected(n.id)
                                setSelecting(false)
                              }}
                            >
                              <span className="truncate">{n.title}</span>
                              {n === current && <Check size={16} />}
                            </button>
                          ))}
                        </div>
                      )}
                      {!selecting && (
                        <div className="flow-source">
                          {book && (
                            <span className="row truncate">
                              <BookOpen size={14} />
                              {book.title}
                            </span>
                          )}
                          <span className="row">
                            <Link2 size={14} />
                            {near.length} linked
                          </span>
                        </div>
                      )}
                    </div>
                  </>
                )}
                {step === 0 && (
                  <>
                    <h1>{current.title}</h1>
                    <div className="flow-reading">
                      <Body text={current.body || source?.quote || current.title} />
                    </div>
                    {book && source && (
                      <button className="flow-link" onClick={() => openSource(source)}>
                        <BookOpen size={15} />
                        Read in {book.title} <ArrowRight size={15} />
                      </button>
                    )}
                    <p className="flow-prompt">
                      When you’re ready, hide the note and explain its main idea.
                    </p>
                  </>
                )}
                {step === 1 && (
                  <>
                    <h1>{current.title}</h1>
                    <p>How would you explain this idea to a friend? Give a concrete example.</p>
                    <textarea
                      aria-label="Your explanation"
                      rows={6}
                      placeholder="From memory, I think…"
                      value={draft}
                      onChange={(e) => patch({ draft: e.target.value })}
                    />
                  </>
                )}
                {step === 2 && (
                  <>
                    <h1>What did you miss?</h1>
                    <p>Compare your explanation with the reference. Correct any gaps before saving.</p>
                    <div className="flow-reading">
                      <span>Original note</span>
                      <Body text={current.body || source?.quote || current.title} />
                    </div>
                    <label className="stack">
                      Your explanation
                      <textarea
                        rows={4}
                        value={draft}
                        onChange={(e) => patch({ draft: e.target.value })}
                      />
                    </label>
                  </>
                )}
                {step === 3 && (
                  <>
                    <h1>Build a connection</h1>
                    <p>
                      Choose an idea that supports or challenges “{current.title}”. Your response will
                      become a linked note.
                    </p>
                    <label className="stack">
                      Connect with
                      <select
                        value={other?.id ?? ''}
                        onChange={(e) => patch({ link: e.target.value || undefined, rationale: '' })}
                      >
                        <option value="">No second note</option>
                        {links.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    {other && (
                      <>
                        <div className="flow-reading">
                          <Body text={other.body || other.source?.quote || other.title} />
                        </div>
                        <textarea
                          aria-label="Explain the connection"
                          rows={3}
                          placeholder="These ideas are connected because…"
                          value={rationale}
                          onChange={(e) => patch({ rationale: e.target.value })}
                        />
                      </>
                    )}
                  </>
                )}
                {step === 4 && (
                  <>
                    <h1>{result ? 'Your idea is connected.' : 'Session complete'}</h1>
                    {result ? (
                      <>
                        <p>
                          Return to your reflection, explore its neighborhood, or turn it into a
                          retrieval question.
                        </p>
                        <button className="flow-result" onClick={() => openNote(result.id)}>
                          <NotebookPen size={19} />
                          <span className="grow truncate">{result.title}</span>
                          <ArrowRight size={17} />
                        </button>
                        <div className="row wrap">
                          <button className="flow-link" onClick={() => go('atlas', result.id)}>
                            <Waypoints size={17} />
                            View map
                          </button>
                          <button
                            className="flow-link"
                            onClick={() => card({ ...noteCard(result), back: draft })}
                          >
                            <Layers size={17} />
                            Make card
                          </button>
                          {cue && (
                            <button
                              className="flow-link"
                              onClick={() => review({ practice: true, ids: [cue.id] })}
                            >
                              <Play size={15} />
                              Practice
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <p>The saved reflection was removed.</p>
                    )}
                  </>
                )}
                {error && (
                  <p role="alert" className="flow-error">
                    {error}
                  </p>
                )}
              </section>
              <div className="flow-foot">
                {step > 0 && step < 4 && (
                  <button className="flow-link" onClick={() => patch({ step: step - 1 })}>
                    <ArrowLeft size={16} />
                    Back
                  </button>
                )}
                <button className="flow-next" onClick={next}>
                  {
                    [
                      'Start session',
                      'Hide note',
                      'Check my recall',
                      'Connect ideas',
                      'Save reflection',
                      'Done',
                    ][step + 1]
                  }
                  <ArrowRight size={18} />
                  <kbd>{step === -1 || step === 0 || step === 4 ? 'Space' : modifierKey + ' ↵'}</kbd>
                </button>
              </div>
            </>
          ) : (
            <section className="flow-content">
              <h1>Begin with one idea.</h1>
              <p>Add a note to practice recalling and connecting it.</p>
              <button className="flow-next" onClick={() => edit()}>
                New note <ArrowRight size={17} />
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
