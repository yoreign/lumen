import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, ChevronDown, Cloud, Cpu, RotateCcw } from 'lucide-react'
import { availability, clip, limits, suggestCard, suggestLink } from './local'
import { askCodex, CodexError, connection, useConnection } from './codex'
import type { Suggestion } from '../discovery/rank'
import { resultLimit } from './meaning'
import type { Note } from '../types'
import './assistant.css'

type Support = Awaited<ReturnType<typeof availability>>
type Request<T> = {
  snapshot: object | string
  input?: ReactNode
  codexLabel: string
  share: string
  action?: string
  run: (signal: AbortSignal, download: boolean, codex: boolean) => Promise<T | null>
  review: (result: T) => ReactNode
}

function Workbench<T>({
  input,
  action,
  share,
  run,
  review,
  snapshot,
  codex,
}: Request<T> & { codex: boolean }) {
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
    if (codex) {
      change('available')
      return
    }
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
  }, [checking, codex])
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
      const response = await run(task.signal, download, codex)
      if (task.signal.aborted) return
      if (response === null) report('No clear connection found. Try another set of notes.')
      else show(response)
      if (download) change('available')
    } catch (error) {
      // Do not echo arbitrary provider errors or malformed output.
      if (!task.signal.aborted)
        report(
          error instanceof CodexError
            ? error.message
            : 'No usable suggestion. Check the model or try a shorter excerpt.',
        )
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
      {!status && !codex && <div role="status">Checking this browser…</div>}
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
          <p id={codex ? warning : undefined}>
            {codex
              ? 'Send ' +
                share +
                ' to OpenAI using your ChatGPT account. Check the result before using it.'
              : 'Only the text below goes to this browser’s on-device model. Check its suggestion before using it.'}
          </p>
          {input && (
            <details className="model-input">
              <summary>Review input excerpts</summary>
              {input}
            </details>
          )}
          {download && (
            <p id={warning}>
              This browser needs a model download first. It can use several GB of data and disk space.
              The browser may continue downloading even if you stop this request.
            </p>
          )}
          {busy ? (
            <div className="row wrap">
              <span role="status">
                {codex
                  ? 'Waiting for Codex…'
                  : download
                    ? 'Preparing model…'
                    : 'Thinking on this device…'}
              </span>
              <button className="btn small-btn" type="button" onClick={cancel}>
                Stop request
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn small-btn"
              aria-describedby={download || codex ? warning : undefined}
              onClick={ask}
            >
              {result ? (
                <RotateCcw size={14} aria-hidden />
              ) : codex ? (
                <Cloud size={14} aria-hidden />
              ) : (
                <Cpu size={14} aria-hidden />
              )}
              {codex
                ? result
                  ? 'Send again to Codex'
                  : 'Send to Codex'
                : download
                  ? 'Download model and continue'
                  : result
                    ? 'Try another suggestion'
                    : action}
            </button>
          )}
        </>
      )}
      {error && <span role="status">{error}</span>}
      {!codex && !busy && (!!error || status === 'downloading' || status === 'unavailable') && (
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

export function Reveal<T>(request: Request<T>) {
  const [open, setOpen] = useState<'browser' | 'codex'>()
  const id = useId()
  const { state, refresh } = useConnection()
  const local = !!request.action && 'LanguageModel' in globalThis
  const remote = state === 'ready' || state === 'login' || state === 'missing' || open === 'codex'
  if (!local && !remote) return null
  return (
    <div className="model-aid">
      {local && (
        <button
          type="button"
          className="inline-action"
          aria-expanded={open === 'browser'}
          aria-controls={id}
          onClick={() => setOpen(open === 'browser' ? undefined : 'browser')}
        >
          <Cpu aria-hidden size={14} /> On-device AI <ChevronDown aria-hidden size={13} />
        </button>
      )}
      {remote && (
        <button
          type="button"
          className="inline-action"
          aria-expanded={open === 'codex'}
          aria-controls={id}
          onClick={() => setOpen(open === 'codex' ? undefined : 'codex')}
        >
          <Cloud aria-hidden size={14} /> {request.codexLabel} <ChevronDown aria-hidden size={13} />
        </button>
      )}
      <div id={id} hidden={!open}>
        {open === 'codex' && state !== 'ready' ? (
          <div className="model-panel">
            <p role="status">{connection[state]}</p>
            <button
              className="inline-action"
              type="button"
              disabled={state === 'checking'}
              onClick={refresh}
            >
              Check connection
            </button>
          </div>
        ) : (
          open && <Workbench key={open} codex={open === 'codex'} {...request} />
        )}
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
  if (!text.trim()) return null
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
      share={fields.question || fields.answer ? 'the passage and card draft' : 'the selected passage'}
      codexLabel="Draft with Codex"
      run={(signal, download, codex) =>
        suggestCard(fields, signal, download, codex ? askCodex : undefined)
      }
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
  if (!candidates.length) return null
  const options = candidates.slice(0, limits.candidates)
  const { fields, input } = notePreview(from, options)
  return (
    <Reveal
      snapshot={JSON.stringify([from.id, fields])}
      input={input}
      action={options.length === 1 ? 'Look for a connection' : 'Compare ' + options.length + ' notes'}
      codexLabel="Suggest a link with Codex"
      share={noteDisclosure(options.length)}
      run={(signal, download, codex) =>
        suggestLink(fields, signal, download, codex ? askCodex : undefined)
      }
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

function noteDisclosure(count: number) {
  return (
    'the starting excerpt and ' + count + (count === 1 ? ' candidate excerpt' : ' candidate excerpts')
  )
}

function notePreview(from: Note, options: Note[]) {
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
  const input = (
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
  )
  return { fields, input }
}

// A human-reviewed second pass over the local shortlist. The order lives only
// in this view and becomes invalid as soon as the source or list changes.
export function useCodexRanking(
  from: Note,
  rows: Suggestion[],
  enabled: boolean,
  reset: () => void,
  fallback?: Suggestion[],
) {
  const [selection, setSelection] = useState<{ from: Note; rows: Suggestion[]; matches: Suggestion[] }>()
  const pool = rows.length ? rows : fallback
  if (!enabled || !pool?.length) return { list: rows }
  if (selection?.from === from && selection.rows === pool) {
    return {
      list: selection.matches,
      ranking: (
        <div className="model-order">
          Ranked by Codex
          <button
            type="button"
            className="inline-action"
            onClick={() => {
              setSelection(undefined)
              reset()
            }}
          >
            Restore local results
          </button>
        </div>
      ),
    }
  }
  const options = pool.slice(0, resultLimit)
  const { fields, input } = notePreview(
    from,
    options.map((row) => row.n),
  )
  const ranking = (
    <Reveal
      codexLabel="Rank with Codex"
      share={noteDisclosure(options.length)}
      snapshot={JSON.stringify([from.id, fields])}
      input={
        <>
          <p>
            {rows.length
              ? 'Compare the local matches by meaning.'
              : 'No local matches. Compare the following candidates by meaning.'}
          </p>
          {input}
        </>
      }
      run={async (signal) => {
        const candidates = fields.candidates.map(({ title, body }) => ({ title, body }))
        const { slots } = await askCodex('rank', { from: fields.from, candidates }, signal)
        if (
          !Array.isArray(slots) ||
          new Set(slots).size !== slots.length ||
          slots.length > options.length
        )
          throw Error()
        const matches = slots.map((slot) => {
          const index = candidates.findIndex((_, i) => slot === 's' + (i + 1))
          if (index === -1) throw Error()
          return options[index]
        })
        return matches.length ? matches : null
      }}
      review={(matches) => (
        <>
          <b>Closest matches</b>
          <ol>
            {matches.map(({ n }) => (
              <li key={n.id} dir="auto">
                {n.title}
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="btn small-btn"
            onClick={() => {
              setSelection({ from, rows: pool, matches })
              reset()
            }}
          >
            Use this ranking
          </button>
        </>
      )}
    />
  )
  return { list: rows, ranking }
}
