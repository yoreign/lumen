import { useStudyKeys } from '../navigation/useStudyKeys'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Clock3, RotateCcw, Hourglass } from 'lucide-react'
import { trial } from '../edition'
import { modifierKey } from '../utils'
import { useWorkspace } from '../context'
import { advance, emptyTrial, methodNames, required, timeLabel, timeUsed } from './model'
import { dueAt, parts, type Stage, type Trial } from './records'
import { Feedback, Practice, Prepare, Read, Ready, type Edit } from './Exercise'
import { Apply, Recall, Result, Score, type Position } from './Assessment'

const savedLabel = trial ? 'Saved in trial' : 'Saved locally'
const headings: Record<Stage, [string, string]> = {
  ready: ['Before you begin', 'Begin reading'],
  read: ['Read and connect', 'Use my notes'],
  prepare: ['Set up your practice', 'Start practice'],
  practice: ['Try from memory', 'Check my practice'],
  check: ['Check the reading', 'Finish studying'],
  rest: ['Give it time', 'Start check'],
  recall: ['What stayed with you?', 'Try a new problem'],
  apply: ['Apply the idea', 'Show answer key'],
  score: ['How did you do?', 'Save self-check'],
  result: ['Your self-check', 'Back to comparison'],
}

function timeHint(t: Trial, now: number) {
  const study =
    t.stage === 'read'
      ? [4, t.started]
      : t.stage === 'prepare' || t.stage === 'practice'
        ? [4, t.practiceAt]
        : t.stage === 'check'
          ? [2, t.feedbackAt]
          : t.stage === 'recall' || t.stage === 'apply'
            ? [4, t.tested]
            : undefined
  if (!study) return
  return study[0] + ' min suggested · ' + timeUsed(now - study[1]!) + ' elapsed'
}

export default function Session({ t, change, position }: Edit & { position?: Position }) {
  const { go, show, active, store } = useWorkspace()
  const status = store.snapshot().status
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const [, refresh] = useState(0)
  const now = Date.now()
  const due = dueAt(t)
  const sample = !position
  const waiting = t.stage === 'rest' && now < due
  const done = t.stage === 'result'
  const hint = timeHint(t, now)
  const [title, label] = headings[t.stage]
  useEffect(() => {
    if (!waiting) return
    const timer = window.setTimeout(
      () => refresh((n) => n + 1),
      Math.max(1, Math.min(due - Date.now() + 1, 2147483647)),
    )
    return () => clearTimeout(timer)
  }, [due, waiting])
  useLayoutEffect(() => {
    document.querySelector('main')?.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
    setError('')
  }, [t.stage])
  function restart() {
    show({
      kind: 'confirm',
      title: 'Restart this sample?',
      description:
        'This clears the practice answers in this tab. Your comparison and library will stay unchanged.',
      label: 'Restart sample',
      action: () => change(emptyTrial()),
    })
  }
  function next() {
    if (!active) return
    if (done || waiting) {
      go('compare')
      return
    }
    const after = advance(t)
    if (after !== t) {
      change(after)
      return
    }
    const missing = required(t).find((key) => !t.text[key]?.trim())
    const part = parts.find((key) => !t.grades[key])
    setError(
      missing
        ? 'Answer each prompt before continuing.'
        : 'Choose a rating for each of the four answers.',
    )
    const el = form.current?.querySelector<HTMLElement>(
      missing ? '[data-response="' + missing + '"]' : '[data-part="' + part + '"] button',
    )
    el?.focus()
    el?.scrollIntoView({ block: 'center' })
  }
  useStudyKeys(active, (e) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.altKey) return
    if (e.target !== document.body && !form.current?.contains(e.target as Node)) return
    e.preventDefault()
    if (!e.repeat) next()
  })
  const edit = {
    t,
    change: (trial: Trial) => {
      setError('')
      change(trial)
    },
  }
  return (
    <form
      ref={form}
      className={'page comparison lab-session stack method-' + t.mode}
      onSubmit={(e) => {
        e.preventDefault()
        next()
      }}
    >
      <div className="between wrap">
        <button className="inline-action" type="button" onClick={() => go('compare')}>
          <ArrowLeft size={16} /> Personal comparison
        </button>
        {!sample && (
          <small className="lab-advice">
            {status === 'saved' ? savedLabel : status === 'saving' ? 'Saving…' : 'Not saved'}
          </small>
        )}
        {sample && t.stage !== 'ready' && (
          <button className="inline-action" type="button" onClick={restart}>
            <RotateCcw size={15} /> Restart sample
          </button>
        )}
      </div>
      <header className="lab-heading">
        <div className="eyebrow">
          {position ? 'Reading ' + (position.index + 1) + ' of 8' : 'Sample'} · {methodNames[t.mode]}
        </div>
        <div className="between wrap">
          <h1 tabIndex={-1} ref={heading}>
            {t.stage === 'rest' && !waiting ? 'Ready for your check' : title}
          </h1>
          {hint && (
            <span className="row lab-advice">
              <Clock3 size={15} />
              {hint}
            </span>
          )}
        </div>
      </header>
      {t.stage === 'ready' ? (
        <Ready {...edit} />
      ) : t.stage === 'read' ? (
        <Read {...edit} />
      ) : t.stage === 'prepare' ? (
        <Prepare {...edit} />
      ) : t.stage === 'practice' ? (
        <Practice {...edit} />
      ) : t.stage === 'check' ? (
        <Feedback {...edit} />
      ) : t.stage === 'rest' ? (
        <section className="stack lab-rest">
          <Hourglass size={29} />
          <h2>
            {waiting
              ? 'Return on ' + timeLabel(due)
              : sample
                ? 'Try the check right away'
                : 'At least 48 hours have passed'}
          </h2>
          <p>
            {waiting
              ? 'Give your memory a chance by leaving this topic alone until the check. Look for the count beside Study guide when a check is due.'
              : 'Allow about four minutes. Recall the reading without help, then try a problem you haven’t seen. You’ll see the answers after both attempts.'}
          </p>
          {sample && (
            <p className="lab-advice">A full comparison waits 48 hours before showing this step.</p>
          )}
        </section>
      ) : t.stage === 'recall' ? (
        <Recall {...edit} />
      ) : t.stage === 'apply' ? (
        <Apply {...edit} />
      ) : t.stage === 'score' ? (
        <Score {...edit} />
      ) : (
        <Result edit={edit} position={position} />
      )}
      {error && (
        <p role="alert" className="lab-error">
          {error}
        </p>
      )}
      <footer className="lab-controls between wrap">
        <span className="lab-advice">
          Continue with <kbd>{modifierKey}</kbd> <kbd>Enter</kbd>
        </span>
        <button className="btn primary" type="submit">
          {waiting ? 'Back to comparison' : label}
          <ArrowRight size={16} />
        </button>
      </footer>
    </form>
  )
}
