import { useStudyKeys } from './navigation/useStudyKeys'
import { modifierKey } from './utils'
import { useMemo, useLayoutEffect, useState, useRef } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  Moon,
  NotebookPen,
  Play,
  ScanSearch,
  Sunrise,
  Waypoints,
  X,
} from 'lucide-react'
import { useWorkspace, noteCard } from './context'
import { afterSave } from './drafts'
import { NoteSelect } from './NoteSelect'
import { RecallCoach } from './assistant/Coach'
import { sourcesOf, ensureEntry } from './zettel/references'
import { titleFromText } from './zettel/roles'
import { isMain } from './zettel/branches'
import { pendingAnswer } from './recentNotes'
import { indexIdeas, wikiOrText, normalize } from './links'
import { canPractice } from './recall/scheduler'
import { Body } from './Notes'
import { editable, uid } from './utils'
import type { Note, Library } from './types'
import { MaterialPicker, useMaterials, type Material } from './FlowMaterial'
import {
  changedSource,
  detachedReflection,
  flowSteps as steps,
  hasUnfinishedFlow,
  startTime,
  suggestedQuestion,
} from './flowSession'
import { passagePlace, sameSource } from './passages'
import { CitationChange, FlowSourceReview } from './FlowSourceReview'
import { FlowRelated } from './discovery/FlowRelated'
import './flow.css'

const prompts = {
  explain: 'How would you explain this idea to a friend? Give a concrete example.',
  apply: 'Where could you use this idea? Predict an outcome and explain why it follows.',
  challenge: 'Under what conditions might this idea fail? Give an example and explain the limit.',
}

// A title can be the entire claim. Keep the hint inside this step so it
// closes on Back from Check, on a fresh attempt and when resuming Flow.
function RecallHeading({ title }: { title?: string }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="flow-recall">
      <div className="between wrap">
        <h1>From memory</h1>
        {title && (
          <button
            className="flow-link"
            aria-expanded={shown}
            aria-controls="flow-recall-title"
            onClick={() => setShown(!shown)}
          >
            {shown ? 'Hide title' : 'Title hint'}
            {shown ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        )}
      </div>
      <p id="flow-recall-title" aria-live="polite">
        {shown && title}
      </p>
    </div>
  )
}

type Session = NonNullable<Library['flow']>
// A pending submission can outlive this view if the learner changes tabs.
// Key it by the immutable session so editing or Back immediately releases it.
const queued = new WeakSet<Session>()
export default function Flow() {
  const {
    data,
    store,
    write,
    active,
    edit,
    openNote,
    openSource,
    card,
    go,
    id,
    review,
    show,
    now,
    toast,
  } = useWorkspace()
  const session = data.flow
  const { current, items, automatic, allowed, notes, setSelected, move } = useMaterials(data, id)
  const change = changedSource(session, current?.note, data.noteHistory)
  // A learner may revisit Read after writing. Keep the cue stable until
  // they explicitly choose a different prompt or edit the later question.
  const freshRead = session?.step === 0 && !hasUnfinishedFlow(session)
  const revision = freshRead ? undefined : change
  const reference = revision ? revision.earlier : current?.note
  const custom = reference?.question?.trim()
  const prompt = session?.prompt ?? (custom ? 'custom' : 'explain')
  const question = prompt === 'custom' ? custom! : prompts[prompt]
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(() =>
    session && queued.has(session) ? session : undefined,
  )
  const frame = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const response = useRef<HTMLTextAreaElement>(null)
  const connect = useRef<HTMLHeadingElement>(null)
  const cue = useRef<HTMLTextAreaElement>(null)
  const [finding, find] = useState(false)
  const [checking, check] = useState<Session>()
  const reviseAnswer = useRef(false)
  const explanation = useRef<HTMLTextAreaElement>(null)
  const focusConnection = useRef(false)
  const step = session?.step ?? -1
  const reviewing = step === 3 && !!revision && !!current?.note && checking === session
  const { status, disconnected } = store.snapshot()
  const waiting = status === 'saving' || (status === 'failed' && !disconnected)
  const publishing = step === 4 && store.committed().flow?.resultId !== session?.resultId
  const pending = publishing || (step === 3 && submitted === session && waiting)
  const pendingLabel = status === 'saving' ? 'Saving…' : 'Not saved'
  const result = notes.find((n) => n.id === session?.resultId)
  const practice = useMemo(() => {
    if (!result) return
    const active = (id: string) =>
      data.cards.filter((c) => c.noteId === id && canPractice(c, now)).map((c) => c.id)
    const reflection = active(result.id)
    if (reflection.length) return { ids: reflection, label: 'Practice reflection' }
    const source = current?.note && active(current.id)
    if (source?.length) return { ids: source, label: 'Practice source' }
  }, [data.cards, current, result, now])
  const hidden = pendingAnswer(data)
  const ideas = useMemo(() => notes.filter((n) => isMain(n) && n.id !== hidden), [notes, hidden])
  const near = useMemo(
    () =>
      current?.note && current.note.role !== 'reference'
        ? (indexIdeas(data.notes).outgoing.get(current.note.id) ?? []).filter((n) => n.id !== hidden)
        : ideas.filter((n) => sourcesOf(n).some((s) => s.bookId === current?.source?.bookId)),
    [current, data.notes, ideas, hidden],
  )
  const links = useMemo(() => {
    const linked = new Set(near.map((n) => n.id))
    return [...near, ...ideas.filter((n) => n.id !== current?.id && !linked.has(n.id))]
  }, [ideas, current, near])
  const other = links.find((n) => n.id === session?.link)
  const localIdea =
    !current?.note && current?.source
      ? near.find(
          (n) =>
            allowed.note(n) &&
            sourcesOf(n).some(
              (s) => s.bookId === current.source?.bookId && s.page === current.source?.page,
            ),
        )
      : undefined
  const source = current?.source
  const book = data.books.find((b) => b.id === source?.bookId)
  const place = book && source ? passagePlace(source, book.format, 'short') : ''
  const reading = !current?.note && !!place
  const citation =
    revision && (!reference || !sameSource(reference.source, source)) ? (
      <CitationChange
        source={source}
        location={book && place ? book.title + ' · ' + place : undefined}
      />
    ) : null
  const draft = session?.draft ?? ''
  const rationale = session?.rationale ?? ''
  const topic = reference?.title ?? (revision ? 'this idea' : current?.title)
  const fallbackTitle = ('Reflection on ' + (topic ?? 'this passage')).replace(/[\[\]\n]/g, ' ')
  const suggestion = useMemo(() => {
    if (step !== 3 || !current || session?.laterQuestion !== undefined) return
    if (revision && !reference && (!session?.prompt || !session.title?.trim())) return
    if (prompt === 'custom') return question
    const original = reference ?? (!revision ? current : undefined)
    // A reference's internal name can be just a location. Check the actual
    // comment or passage against the answer before offering a recall cue.
    const cueTopic =
      reference?.role === 'reference'
        ? titleFromText(reference.body.trim() || reference.source?.quote || '')
        : topic
    if (!cueTopic && !session?.title?.trim()) return
    return suggestedQuestion(session?.title, cueTopic ?? '', question, notes, [
      draft,
      original?.body,
      original?.source?.quote,
    ])
  }, [
    step,
    current,
    topic,
    draft,
    prompt,
    question,
    notes,
    session?.title,
    session?.laterQuestion,
    session?.prompt,
    reference,
    !!revision,
  ])
  const laterQuestion = session?.laterQuestion ?? suggestion ?? ''
  const cueHint =
    suggestion === null
      ? 'This wording may give away the answer. Try asking about it in your own words.'
      : suggestion === ''
        ? 'Another note uses this prompt. Give this idea its own question.'
        : ''
  const original = current?.note ? (
    <Body
      text={current.body || source?.quote || current.title}
      sources={sourcesOf(current.note)}
      onSource={(s) => openSource(s, 'preview')}
    />
  ) : (
    <p className="flow-excerpt">{current?.body}</p>
  )
  function patch(partial: Partial<Session>) {
    setError('')
    write((d) => (d.flow ? { ...d, flow: { ...d.flow, ...partial } } : d))
  }
  function choosePrompt(kind?: Session['prompt']) {
    patch({ prompt: kind })
    // After a pointer choice, let Space advance as advertised on the main
    // action. The browser would otherwise press the selected option again.
    panel.current?.querySelector<HTMLButtonElement>('.flow-next')?.focus({ preventScroll: true })
  }
  const priorLink = useRef<string | undefined>(undefined)
  function chooseConnection(id: string, fromSearch = false) {
    const previous = session?.link ?? priorLink.current
    const link = links.find((n) => n.id === id)
    function useConnection() {
      focusConnection.current = fromSearch
      priorLink.current = link?.id ?? previous
      patch({ link: link?.id })
    }
    if (!link || link.id === previous || !rationale.trim()) return useConnection()
    show({
      kind: 'confirm',
      title: 'Use this explanation for a different connection?',
      description:
        'Keep your text and review how it relates to “' +
        link.title +
        '” before saving. Cancel to leave your current choice and explanation together.',
      label: 'Keep and edit',
      tone: 'primary',
      action: useConnection,
    })
  }
  useLayoutEffect(() => {
    if (!focusConnection.current) return
    focusConnection.current = false
    explanation.current?.focus()
  }, [session?.link, finding])
  function start(n: Material) {
    setError('')
    write((d) => ({
      ...d,
      flow: {
        ...(n.note ? { noteId: n.id } : { passage: n.source }),
        step: 0,
        draft: '',
        started: startTime(n.note, d.noteHistory),
      },
    }))
  }
  function reset() {
    if (store.snapshot().data.flow !== session) return
    setSelected(current?.id ?? '')
    write((d) => ({ ...d, flow: undefined }))
    setError('')
  }
  function cancel() {
    if (!hasUnfinishedFlow(session)) {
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
    if (!current || pending) return
    if (step === -1) return start(current)
    if (step === 1 && !draft.trim()) return setError('Try writing one sentence, even if you’re unsure.')
    if (step === 2 && !draft.trim())
      return setError('Keep at least one idea in your revised explanation.')
    if (step === 3) {
      if (other && !rationale.trim())
        return setError('Explain the connection or choose “No second note”.')
      const title = session?.title?.trim() || fallbackTitle
      if (/[\[\]\n]/.test(title)) return setError('Give your note a title without square brackets.')
      if (revision && !reviewing) return check(session)
      check(undefined)
      let label = title,
        number = 1
      const names = new Set(notes.map((n) => normalize(n.title)))
      while (names.has(normalize(label))) label = title + ' (' + ++number + ')'
      const t = Date.now()
      const n: Note = {
        id: uid(),
        title: label,
        question: laterQuestion.trim() || undefined,
        body:
          draft.trim() +
          (other
            ? '\n\n**Connection to ' + wikiOrText(other.title, notes) + '**\n\n' + rationale.trim()
            : rationale.trim()
              ? '\n\n' + rationale.trim()
              : ''),
        created: t,
        updated: t,
        tags: current.note ? [...current.note.tags] : [],
        links: [
          ...(current.note && current.note.role !== 'reference' ? [current.id] : []),
          ...(other ? [other.id] : []),
        ],
        source,
      }
      const additional = current.note ? sourcesOf(current.note).slice(1) : []
      const completed = { ...session!, step: 4, resultId: n.id }
      delete completed.laterQuestion
      // The completed session no longer carries the question. Keep the
      // editable session intact until its entire text is durable, including
      // a deliberately cleared cue. A later edit or Back cancels this save.
      if (waiting) {
        queued.add(session!)
        setSubmitted(session)
      }
      afterSave(
        store,
        () => {
          queued.delete(session!)
          const latest = store.snapshot().data
          if (latest.flow !== session) return
          if (latest.notes !== data.notes) {
            setSubmitted(undefined)
            return toast('Your notes changed. Review the connection before saving your reflection.')
          }
          write((d) => {
            const bound = source && ensureEntry(d, source)
            const next = bound?.data ?? d
            const citations = bound ? [bound.source, ...additional] : []
            const note = bound
              ? { ...n, updated: Date.now(), source: bound.source, sources: citations }
              : n
            return { ...next, notes: [...next.notes, note], flow: completed }
          })
        },
        true,
      )
      return
    }
    if (step === 4) {
      reset()
      if (reading && source) openSource(source, 'continue')
      return
    }
    patch({
      step: step + 1,
      ...(step === 1 && !session?.first ? { first: draft.trim() } : {}),
      ...(freshRead && change ? { started: startTime(current.note, data.noteHistory) } : {}),
    })
  }
  useLayoutEffect(() => {
    // The whole scene scrolls on phones, only the writing pane on desktop.
    frame.current?.scrollTo(0, 0)
    panel.current?.scrollTo(0, 0)
    if (step === 1 || (step === 2 && reviseAnswer.current)) {
      reviseAnswer.current = false
      response.current?.focus()
    } else if (step === 3) connect.current?.focus({ preventScroll: true })
    else if (
      step !== 2 &&
      document.activeElement instanceof HTMLElement &&
      panel.current?.contains(document.activeElement)
    )
      document.activeElement.blur()
  }, [step])
  useLayoutEffect(() => {
    if (error) panel.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'nearest' })
  }, [error])
  useStudyKeys(active && !finding && !reviewing, (e) => {
    if (e.repeat || e.altKey || !current) return
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      next()
      return
    }
    if (editable(e.target) || e.metaKey || e.ctrlKey) return
    if (step === 3 && e.key === 'u' && links.length && !pending) {
      e.preventDefault()
      find(true)
    }
    if (step === -1 && (e.key === 'j' || e.key === 'k')) {
      e.preventDefault()
      move(e.key === 'j' ? 1 : -1)
    }
    if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault()
      next()
    }
    if (e.key === 'ArrowLeft' && step > 0 && step < 4) patch({ step: step - 1 })
  })
  return (
    <div ref={frame} className={session ? 'flow flow-session' : 'flow'}>
      <aside className="moon-scene">
        <span className="row">
          <Moon size={18} />
          Flow
        </span>
        <div className="moon-caption" aria-live="polite" aria-atomic="true">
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
              <span>
                {publishing
                  ? 'Reflection'
                  : step === 4
                    ? 'Session complete'
                    : 'Step ' + (step + 1) + ' of 4'}
              </span>
              <p>{publishing ? pendingLabel : step === 4 ? 'Well done.' : steps[step]}</p>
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
              <span className="flow-label">Focus session</span>
              {session && (
                <span className="flow-stage" role="status">
                  {step === 4 ? (
                    publishing ? (
                      pendingLabel
                    ) : (
                      'Complete'
                    )
                  ) : (
                    <>
                      {steps[step]}{' '}
                      <small>
                        {step + 1} of {steps.length}
                      </small>
                    </>
                  )}
                </span>
              )}
            </div>
            {session ? (
              <button onClick={cancel} disabled={pending} className="flow-exit">
                {step === 4 ? (reading ? 'Study another' : 'Finish') : 'End session'}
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
                    <span aria-current={step === i ? 'step' : undefined}>
                      {step > i ? <Check size={13} /> : '0' + (i + 1)} {s}
                    </span>
                  </div>
                ))}
              </div>
              <section className="flow-content">
                {revision && (
                  <div className="flow-revision" role="status">
                    <strong>The starting note changed.</strong>{' '}
                    {!reference && !session?.prompt
                      ? 'The earlier prompt is no longer available. Check your answer before saving.'
                      : step === 1
                        ? 'Keep writing from memory. You can compare with the current note next.'
                        : 'Check that your answer and question still fit the current note.'}
                    {step === 2 &&
                      current.note?.question &&
                      current.note.question !== reference?.question && (
                        <p>
                          <strong>Current question</strong> {current.note.question}
                        </p>
                      )}
                    {step === 2 && citation}
                  </div>
                )}
                {step === -1 && (
                  <>
                    <h1>What will you remember?</h1>
                    <p>
                      Read {current.note ? 'a note' : 'a passage'}, explain it from memory, then check
                      your answer and connect it to another idea.
                    </p>
                    <MaterialPicker
                      current={current}
                      items={items}
                      automatic={automatic}
                      book={book}
                      linked={near.length}
                      select={setSelected}
                    />
                  </>
                )}
                {step === 0 && (
                  <>
                    <h1>{current.title}</h1>
                    <div className="flow-reading">{original}</div>
                    {book && source && (
                      <button className="flow-link" onClick={() => openSource(source)}>
                        <BookOpen size={15} />
                        Read in {book.title} <ArrowRight size={15} />
                      </button>
                    )}
                    <div className="flow-kinds" role="group" aria-label="Recall prompt">
                      {custom && (
                        <button aria-pressed={prompt === 'custom'} onClick={() => choosePrompt()}>
                          My question
                        </button>
                      )}
                      {(['explain', 'apply', 'challenge'] as const).map((kind) => (
                        <button
                          key={kind}
                          aria-pressed={prompt === kind}
                          onClick={() => choosePrompt(kind)}
                        >
                          {kind === 'explain'
                            ? 'Explain it'
                            : kind === 'apply'
                              ? 'Apply it'
                              : 'Test its limits'}
                        </button>
                      ))}
                    </div>
                    <p className="flow-prompt flow-question">{question}</p>
                  </>
                )}
                {step === 1 && (
                  <>
                    <RecallHeading
                      key={session?.started}
                      title={current.note ? reference?.title : current.title}
                    />
                    <p className="flow-question" id="flow-recall-question">
                      {question}
                    </p>
                    <textarea
                      ref={response}
                      aria-label="Your explanation"
                      aria-describedby="flow-recall-question"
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
                    <p>Compare your answer with the source. Revise any gaps.</p>
                    <div className="flow-reading">
                      <div className="between flow-compare">
                        <span>
                          {revision
                            ? 'Current note'
                            : current.note
                              ? 'Original note'
                              : 'Original passage'}
                        </span>
                        <button
                          className="flow-jump"
                          onClick={() => {
                            response.current?.focus({ preventScroll: true })
                            response.current?.scrollIntoView({ block: 'center' })
                          }}
                        >
                          Edit answer <ArrowDown size={15} />
                        </button>
                      </div>
                      {original}
                    </div>
                    {session?.first && session.first !== draft.trim() && (
                      <details className="flow-first">
                        <summary>Your first attempt</summary>
                        <p>{session.first}</p>
                      </details>
                    )}
                    <p className="flow-question flow-reminder">{question}</p>
                    <label className="stack flow-answer">
                      Your explanation
                      <textarea
                        ref={response}
                        rows={4}
                        value={draft}
                        onChange={(e) => patch({ draft: e.target.value })}
                      />
                    </label>
                    {session?.first?.trim() && (
                      <RecallCoach
                        attempt={draft}
                        reference={current.body.trim() || source?.quote || current.title}
                        prompt={question}
                      />
                    )}
                  </>
                )}
                {step === 3 && (
                  <>
                    <h1 tabIndex={-1} ref={connect}>
                      Build a connection
                    </h1>
                    <div className="stack flow-field">
                      <div className="between wrap">
                        <label htmlFor="flow-title">Reflection title</label>
                        <small id="flow-title-hint">
                          {revision
                            ? 'Current note linked'
                            : current.note
                              ? 'Original note linked'
                              : 'Source citation kept'}
                        </small>
                      </div>
                      <input
                        id="flow-title"
                        aria-describedby="flow-title-hint"
                        placeholder={fallbackTitle}
                        value={session?.title ?? ''}
                        onKeyDown={(e) => {
                          if (
                            e.key !== 'Tab' ||
                            e.shiftKey ||
                            e.altKey ||
                            e.ctrlKey ||
                            e.metaKey ||
                            e.nativeEvent.isComposing ||
                            !suggestion ||
                            prompt === 'custom' ||
                            !cue.current
                          )
                            return
                          // WebKit collapses a textarea selection after native Tab focus.
                          // Complete this one keyboard move synchronously. A later select
                          // could overwrite a tap, a caret move or the learner’s first word.
                          e.preventDefault()
                          cue.current.focus()
                          cue.current.select()
                        }}
                        onChange={(e) => patch({ title: e.target.value })}
                      />
                    </div>
                    <div className="stack flow-field">
                      <div className="between wrap">
                        <label htmlFor="flow-later">Question for later</label>
                        <small id="flow-later-use">Saved with the note</small>
                      </div>
                      <textarea
                        ref={cue}
                        id="flow-later"
                        aria-describedby={cueHint ? 'flow-later-use flow-later-hint' : 'flow-later-use'}
                        rows={3}
                        maxLength={4000}
                        placeholder="Ask about one idea or leave blank"
                        value={laterQuestion}
                        onChange={(e) => patch({ laterQuestion: e.target.value })}
                      />
                      {cueHint && <small id="flow-later-hint">{cueHint}</small>}
                    </div>
                    {!!links.length && (
                      <div className="stack flow-connect">
                        <div className="between wrap">
                          <span>Connect with another idea</span>
                          <button
                            className="flow-find"
                            aria-keyshortcuts="U"
                            disabled={pending}
                            onClick={() => find(true)}
                          >
                            <ScanSearch size={15} /> Find related main notes{' '}
                            <kbd aria-hidden="true">U</kbd>
                          </button>
                        </div>
                        <NoteSelect
                          items={links}
                          value={other}
                          label="Connect with another idea"
                          optional
                          choose={chooseConnection}
                        />
                        {localIdea && !other && !rationale.trim() && (
                          <button className="flow-local" onClick={() => chooseConnection(localIdea.id)}>
                            <NotebookPen size={15} />
                            <span>From {place}</span>
                            <strong className="grow truncate">{localIdea.title}</strong>
                            <ArrowRight size={15} />
                          </button>
                        )}
                        {finding && (
                          <FlowRelated
                            material={current}
                            candidates={links}
                            waiting={data.forecast?.active?.noteId}
                            explanation={draft}
                            title={session?.title}
                            close={() => find(false)}
                            choose={(id) => {
                              find(false)
                              chooseConnection(id, true)
                            }}
                          />
                        )}
                      </div>
                    )}
                    {other && (
                      <div className="flow-reading">
                        <Body
                          text={other.body || other.source?.quote || other.title}
                          sources={sourcesOf(other)}
                          onSource={(s) => openSource(s, 'preview')}
                        />
                      </div>
                    )}
                    {(other || session?.rationale !== undefined) && (
                      <>
                        {!other && (
                          <p className="flow-prompt">
                            {session?.link ? 'The second note is no longer available. ' : ''}
                            Your extra thought will be saved with the reflection unless you clear it.
                          </p>
                        )}
                        <textarea
                          ref={explanation}
                          aria-label={other ? 'Explain the connection' : 'Extra thought'}
                          rows={3}
                          placeholder={
                            other
                              ? 'These ideas are connected because…'
                              : 'Add a thought without a link…'
                          }
                          value={rationale}
                          onChange={(e) => patch({ rationale: e.target.value })}
                        />
                      </>
                    )}
                  </>
                )}
                {publishing && (
                  <>
                    <h1>{status === 'saving' ? 'Saving your reflection…' : 'Reflection not saved'}</h1>
                    <p>Your draft is saved. Finish saving the note before starting another session.</p>
                  </>
                )}
                {step === 4 && !publishing && (
                  <>
                    <h1>
                      {result
                        ? result.links.length
                          ? 'Your idea is connected.'
                          : 'Reflection complete.'
                        : 'Session complete'}
                    </h1>
                    {result ? (
                      <>
                        <p>
                          Your reflection is saved as a main note. Create a flashcard for scheduled
                          review.
                        </p>
                        <button className="flow-result" onClick={() => openNote(result.id)}>
                          <NotebookPen size={19} />
                          <span className="grow truncate">{result.title}</span>
                          <ArrowRight size={17} />
                        </button>
                        <div className="row wrap">
                          <button className="flow-link" onClick={() => go('atlas', result.id)}>
                            <Waypoints size={17} />
                            View connections
                          </button>
                          <button className="flow-link" onClick={() => card(noteCard(result))}>
                            <Layers size={17} />
                            Create flashcard
                          </button>
                          {(!data.forecast?.active || data.forecast.active.noteId === result.id) && (
                            <button
                              className="flow-link"
                              onClick={() => show({ kind: 'forecast', noteId: result.id })}
                            >
                              <Sunrise size={17} />
                              {data.forecast?.active ? 'Open one-day check' : 'Predict recall'}
                            </button>
                          )}
                          {practice && (
                            <button
                              className="flow-link"
                              onClick={() => review({ practice: true, ids: practice.ids })}
                            >
                              <Play size={15} />
                              {practice.label}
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
              {reviewing && current.note && (
                <FlowSourceReview
                  note={current.note}
                  question={laterQuestion.trim()}
                  answer={draft.trim()}
                  citation={citation}
                  close={() => check(undefined)}
                  revise={() => {
                    reviseAnswer.current = true
                    check(undefined)
                    patch({ step: 2 })
                  }}
                  save={next}
                />
              )}
              <div className="flow-foot">
                {step > 0 && step < 4 && (
                  <button className="flow-link" onClick={() => patch({ step: step - 1 })}>
                    <ArrowLeft size={16} />
                    Back
                  </button>
                )}
                <button className="flow-next" disabled={pending} onClick={next}>
                  {pending
                    ? pendingLabel
                    : [
                        'Start session',
                        current.note ? 'Hide note' : 'Hide passage',
                        'Check my recall',
                        'Connect ideas',
                        'Save reflection',
                        reading ? 'Continue reading ' + place : 'Done',
                      ][step + 1]}
                  {!pending && (
                    <>
                      <ArrowRight size={18} />
                      <kbd>{step === -1 || step === 0 || step === 4 ? 'Space' : modifierKey + ' ↵'}</kbd>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : session ? (
            <section className="flow-content">
              <h1>The starting note is missing.</h1>
              {step === 4 ? (
                result ? (
                  <button className="flow-next" onClick={() => openNote(result.id)}>
                    Open saved reflection <ArrowRight size={17} />
                  </button>
                ) : (
                  <p>The saved reflection was removed.</p>
                )
              ) : (
                <>
                  <p>Restore the original note to resume this session, or end it to start another.</p>
                  {data.noteHistory?.some((v) => v.note.id === session.noteId) && (
                    <button
                      className="flow-link"
                      onClick={() => show({ kind: 'history', id: session.noteId })}
                    >
                      Note history <ArrowRight size={15} />
                    </button>
                  )}
                  {hasUnfinishedFlow(session) && (
                    <>
                      <p>You can keep a separate copy of your writing. This session will stay paused.</p>
                      <button className="flow-next" onClick={() => edit(detachedReflection(session))}>
                        Open writing as a new note <NotebookPen size={17} />
                      </button>
                    </>
                  )}
                </>
              )}
            </section>
          ) : items.length ? (
            <section className="flow-content">
              <h1>Choose your starting material</h1>
              <p>
                Your study material is hidden during recall. Finish the exercise or choose what to read
                yourself.
              </p>
              <button className="flow-next" onClick={() => setSelected(items[0].id)}>
                Browse study material <ArrowRight size={17} />
              </button>
            </section>
          ) : (
            <section className="flow-content">
              <h1>Begin with one idea.</h1>
              <p>
                Write a main note, or highlight a passage in a book and return here to practise from
                memory.
              </p>
              <button className="flow-link" onClick={() => go('library')}>
                <BookOpen size={17} /> Open library
              </button>
              <button className="flow-next" onClick={() => edit()}>
                New main note <ArrowRight size={17} />
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
