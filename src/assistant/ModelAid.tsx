import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, ChevronDown, Cpu, RotateCcw } from 'lucide-react'
import { availability, clip, limits, suggestCard, suggestLink } from './local'
import type { Note } from '../types'
import './assistant.css'

type Support = Awaited<ReturnType<typeof availability>>
type Request<T> = {
  snapshot: object | string
  input: ReactNode
  action: string
  run: (signal: AbortSignal, download: boolean) => Promise<T | null>
  review: (result: T) => ReactNode
}

function Workbench<T>({ input, action, run, review, snapshot }: Request<T>) {
  const [status, change] = useState<Support>()
  const [checking, setChecking] = useState(0)
  const [result, show] = useState<T>()
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  const current = useRef<AbortController | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const warning = useId()
  const download = status === 'downloadable'

  // A browser may block access, or let a model disappear between calls.
  // Query capabilities separately from creating a session. Opening this
  // view must never download a language model.
  useEffect(() => {
    let valid = true
    const timeout = window.setTimeout(() => {
      if (valid) {
        valid = false
        change('unavailable')
      }
    }, 7000)
    void availability().then((support) => {
      if (valid) {
        clearTimeout(timeout)
        change(support)
      }
    })
    return () => {
      valid = false
      clearTimeout(timeout)
    }
  }, [checking])
  // Abort stale work before a new draft is painted. Keep the capability
  // check and open disclosure independent of the learner's keystrokes.
  useLayoutEffect(() => {
    show(undefined)
    report('')
    wait(false)
    return () => {
      current.current?.abort()
      current.current = null
    }
  }, [snapshot])
  function check() {
    change(undefined)
    report('')
    setChecking((n) => n + 1)
  }
  function cancel() {
    current.current?.abort()
    current.current = null
    wait(false)
    report('Request stopped. Your work is unchanged.')
  }
  async function ask() {
    if (current.current || (!download && status !== 'available')) return
    const task = new AbortController()
    current.current = task
    report('')
    show(undefined)
    wait(true)
    try {
      const response = await run(task.signal, download)
      if (task.signal.aborted) return
      if (response === null) report('No clear connection found. Try another set of notes.')
      else show(response)
      if (download) change('available')
    } catch {
      // Do not echo arbitrary provider errors or malformed output.
      if (!task.signal.aborted) report('No usable suggestion. Check the model or try a shorter excerpt.')
    } finally {
      if (current.current === task) {
        current.current = null
        wait(false)
        requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'nearest' }))
      }
    }
  }
  return (
    <div className="model-panel" ref={panel}>
      {!status && <div role="status">Checking this browser…</div>}
      {status === 'unavailable' && (
        <p role="status">
          This browser can’t run the English on-device model here. You can still use Lumen’s offline
          suggestions.
        </p>
      )}
      {status === 'downloading' && (
        <p role="status">
          Your browser is downloading its language model. Check again when it finishes.
        </p>
      )}
      {(status === 'available' || download) && (
        <>
          <p>
            Only the text below goes to this browser’s on-device model. Check its suggestion before using
            it.
          </p>
          <details className="model-input">
            <summary>Review input excerpts</summary>
            {input}
          </details>
          {download && (
            <p id={warning}>
              This browser needs a model download first. It can use several GB of data and disk space.
              The browser may continue downloading even if you stop this request.
            </p>
          )}
          {busy ? (
            <div className="row wrap">
              <span role="status">{download ? 'Preparing model…' : 'Thinking on this device…'}</span>
              <button className="btn small-btn" type="button" onClick={cancel}>
                Stop request
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn small-btn"
              aria-describedby={download ? warning : undefined}
              onClick={ask}
            >
              {result ? <RotateCcw size={14} aria-hidden /> : <Cpu size={14} aria-hidden />}
              {download ? 'Download model and continue' : result ? 'Try another suggestion' : action}
            </button>
          )}
        </>
      )}
      {error && <span role="status">{error}</span>}
      {!busy && (!!error || status === 'downloading' || status === 'unavailable') && (
        <button type="button" className="inline-action" onClick={check}>
          Check availability
        </button>
      )}
      <div aria-live="polite" aria-atomic="true">
        {result && <div className="model-result">{review(result)}</div>}
      </div>
    </div>
  )
}

function Reveal<T>(request: Request<T>) {
  const [open, setOpen] = useState(false)
  const id = useId()
  // Don't advertise a button with no action in browsers lacking the API.
  // The guide explains browser support and the no-model path.
  if (!('LanguageModel' in globalThis)) return null
  return (
    <div className="model-aid">
      <button
        type="button"
        className="inline-action"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <Cpu aria-hidden size={14} /> On-device AI <ChevronDown aria-hidden size={13} />
      </button>
      <div id={id} hidden={!open}>
        {open && <Workbench {...request} />}
      </div>
    </div>
  )
}

type CardProps = {
  text: string
  front: string
  back: string
  onUse: (question: string, answer: string) => void
  warning?: string
}
export function CardAdvisor({ text, front, back, onUse, warning }: CardProps) {
  const snapshot = useMemo(() => ({}), [text, front, back])
  if (!('LanguageModel' in globalThis) || !text.trim()) return null
  const fields = {
    text: clip(text, limits.text),
    question: clip(front, limits.question),
    answer: back.trim() === text.trim() ? '' : clip(back, limits.answer),
  }
  return (
    <Reveal
      snapshot={snapshot}
      input={
        <>
          <b>Source</b>
          <p dir="auto">{fields.text}</p>
          {fields.question && (
            <>
              <b>Current question</b>
              <p dir="auto">{fields.question}</p>
            </>
          )}
          {fields.answer && (
            <>
              <b>Current answer</b>
              <p dir="auto">{fields.answer}</p>
            </>
          )}
        </>
      }
      action="Suggest a card"
      run={(signal, download) => suggestCard(fields, signal, download)}
      review={({ question, answer }) => (
        <>
          <b dir="auto">{question}</b>
          <p dir="auto">{answer}</p>
          <button
            type="button"
            className="btn small-btn"
            aria-describedby={warning}
            disabled={question === front && answer === back}
            onClick={() => onUse(question, answer)}
          >
            Use in editor <ArrowRight aria-hidden size={14} />
          </button>
        </>
      )}
    />
  )
}

type LinkProps = { from: Note; candidates: Note[]; onReview: (to: Note, reason: string) => void }
export function LinkAdvisor({ from, candidates, onReview }: LinkProps) {
  if (!candidates.length || !('LanguageModel' in globalThis)) return null
  const options = candidates.slice(0, limits.candidates)
  const excerpt = (n: Note, max: number) => ({
    title: clip(n.title, limits.title),
    body:
      clip(n.body, max) ||
      (n.source?.quote.trim() ? clip('Source passage · ' + n.source.quote, max) : ''),
  })
  const fields = {
    from: excerpt(from, limits.from),
    candidates: options.map((n) => ({ id: n.id, ...excerpt(n, limits.body) })),
  }
  return (
    <Reveal
      snapshot={JSON.stringify([from.id, fields])}
      input={
        <>
          <b dir="auto">{fields.from.title}</b>
          <p dir="auto">{fields.from.body}</p>
          <ol>
            {fields.candidates.map((n) => (
              <li key={n.id}>
                <b dir="auto">{n.title}</b>
                <p dir="auto">{n.body}</p>
              </li>
            ))}
          </ol>
        </>
      }
      action={options.length === 1 ? 'Look for a connection' : 'Compare ' + options.length + ' notes'}
      run={(signal, download) => suggestLink(fields, signal, download)}
      review={({ id, reason }) => {
        const selected = options.find((n) => n.id === id)
        return (
          selected && (
            <>
              <b dir="auto">{selected.title}</b>
              <p dir="auto">{reason}</p>
              <button type="button" className="btn small-btn" onClick={() => onReview(selected, reason)}>
                Review link <ArrowRight aria-hidden size={14} />
              </button>
            </>
          )
        )
      }}
    />
  )
}
