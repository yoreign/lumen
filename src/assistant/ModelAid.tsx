import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, ChevronDown, Sparkles, RotateCcw } from 'lucide-react'
import { useProvider } from './provider'
import { availability, clip, limits, suggestLink } from './local'
import { askCodex, canConnect, CodexError, connection, useConnection } from './codex'
import type { Suggestion } from '../discovery/rank'
import { resultLimit } from './meaning'
import type { Note } from '../types'
import { useVisibility } from './visibility'
import './assistant.css'

type Support = Awaited<ReturnType<typeof availability>>
type Request<T> = {
  snapshot: object | string
  input?: ReactNode
  share?: string
  draftSummary?: ReactNode
  action?: string
  controls?: ReactNode
  adjust?: ReactNode
  instructionExample?: string
  disabled?: boolean
  run: (
    signal: AbortSignal,
    download: boolean,
    codex: boolean,
    instruction?: string,
  ) => Promise<T | null>
  review: (result: T) => ReactNode
}

export function Workbench<T>({
  input,
  action,
  share,
  draftSummary,
  run,
  review,
  snapshot,
  codex,
  controls,
  adjust,
  instructionExample,
  disabled,
}: Request<T> & { codex: boolean }) {
  const [status, change] = useState<Support>()
  const [checking, setChecking] = useState(0)
  const [result, show] = useState<T>()
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  const [instruction, instruct] = useState('')
  const sentInstruction = useRef(false)
  const hint = useId()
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
    // A retry can repeat the disclosed request. Changing its material after
    // submission must never reuse an instruction meant for another excerpt.
    if (sentInstruction.current) instruct('')
    sentInstruction.current = false
  }, [snapshot])
  useLayoutEffect(() => {
    show(undefined)
    report('')
    wait(false)
    return () => {
      current.current?.abort()
      current.current = null
    }
  }, [snapshot, instruction])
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
    if (disabled || current.current || (!download && status !== 'available')) return
    const task = new AbortController()
    current.current = task
    sentInstruction.current = !!instruction.trim()
    report('')
    show(undefined)
    wait(true)
    try {
      const response = await run(task.signal, download, codex, instruction.trim() || undefined)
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
  const flashcard = !!draftSummary
  const reviewing = flashcard && !!result
  const ready = status === 'available' || download
  useLayoutEffect(() => {
    if (!flashcard || !ready) return
    // Replacing a focused action (Generate, Stop, Change options) can leave
    // focus on the document. Keep keyboard navigation inside the workbench.
    if (document.activeElement === document.body) panel.current?.focus({ preventScroll: true })
    const root = panel.current!.closest('.model-aid')
    root?.scrollIntoView({ block: 'nearest' })
  }, [flashcard, ready, reviewing, busy])
  const direction = instructionExample && (
    <label>
      {flashcard ? 'Extra instructions (optional)' : 'Optional instruction'}
      <input
        value={instruction}
        aria-label="Optional instruction"
        aria-describedby={flashcard ? undefined : hint}
        maxLength={240}
        onChange={(event) => {
          sentInstruction.current = false
          instruct(event.target.value)
        }}
        placeholder={instructionExample}
        autoComplete="off"
      />
      {!flashcard && (
        <span id={hint} className="model-hint">
          For this request only.
        </span>
      )}
    </label>
  )
  return (
    <div
      className={flashcard ? 'model-panel card-drafting' : 'model-panel'}
      ref={panel}
      tabIndex={flashcard ? -1 : undefined}
      onKeyDown={(event) => {
        // The task may be inside a note editor, review or passage picker.
        // Its controls must not also submit the host form or grade a flashcard.
        if (event.key !== 'Escape') event.stopPropagation()
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault()
      }}
    >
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
      {ready && (
        <>
          {!reviewing && controls}
          {flashcard ? (
            !reviewing && (
              <>
                {input}
                {direction}
                <p id={warning} className="draft-disclosure">
                  {codex
                    ? 'Generating a draft sends the text above to OpenAI through your ChatGPT account.'
                    : 'The text above stays on this device.'}
                </p>
              </>
            )
          ) : (
            <>
              {codex && direction && (
                <details className="model-adjust">
                  <summary>Adjust{instruction.trim() ? ' · instruction added' : ''}</summary>
                  {adjust}
                  {direction}
                </details>
              )}
              <p id={codex ? warning : undefined}>
                {codex
                  ? 'Send ' +
                    share +
                    ' to OpenAI using your ChatGPT account. Check the result before using it.'
                  : 'Only the text below goes to this browser’s on-device model. Check its suggestion before using it.'}
              </p>
              {input && (
                <details className="model-input" open={codex}>
                  <summary>Review input excerpts</summary>
                  {input}
                  {instruction.trim() && (
                    <>
                      <b>Instruction</b>
                      <p dir="auto">{instruction.trim()}</p>
                    </>
                  )}
                </details>
              )}
            </>
          )}
          {download && (
            <p id={flashcard ? hint : warning}>
              This browser needs a model download first. It can use several GB of data and disk space.
              The browser may continue downloading even if you stop this request.
            </p>
          )}
          {busy ? (
            <div className="row wrap">
              <span role="status">
                {download
                  ? 'Preparing model…'
                  : flashcard
                    ? 'Generating draft…'
                    : 'Waiting for a suggestion…'}
              </span>
              <button className="btn small-btn" type="button" onClick={cancel}>
                Stop request
              </button>
            </div>
          ) : (
            !reviewing && (
              <button
                type="button"
                className={flashcard ? 'btn primary' : 'btn small-btn'}
                aria-describedby={
                  flashcard && download
                    ? warning + ' ' + hint
                    : flashcard || download || codex
                      ? warning
                      : undefined
                }
                disabled={disabled}
                onClick={ask}
              >
                {result ? <RotateCcw size={14} aria-hidden /> : <Sparkles size={14} aria-hidden />}
                {download
                  ? 'Download model and continue'
                  : flashcard
                    ? 'Generate draft'
                    : result
                      ? 'Try another suggestion'
                      : codex
                        ? 'Send to AI'
                        : action}
              </button>
            )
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
        {result && (
          <div className="model-result">
            {review(result)}
            {reviewing && (
              <>
                <details className="model-input">
                  <summary>What {codex ? 'was sent to OpenAI' : 'the model used'}</summary>
                  {draftSummary}
                  {instruction.trim() && (
                    <>
                      <b>Instruction</b>
                      <p dir="auto">{instruction.trim()}</p>
                    </>
                  )}
                </details>
                <div className="model-actions">
                  <button type="button" className="inline-action" onClick={ask}>
                    <RotateCcw size={14} aria-hidden />
                    Generate again
                  </button>
                  <button type="button" className="inline-action" onClick={() => show(undefined)}>
                    Change options
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// Opening a different action disposes the previous workbench (and its abort
// controller). No conversation state or user instruction crosses tasks.
let closeCurrent: (() => void) | undefined
export function ProviderToggle({
  browser = false,
  label,
  children,
  onExpanded,
}: {
  browser?: boolean
  label: string
  children: (codex: boolean, close: () => void) => ReactNode
  onExpanded?: (expanded: boolean) => void
}) {
  const [active, setActive] = useState<'browser' | 'codex'>()
  const id = useId()
  const { state, refresh } = useConnection()
  const provider = useProvider(state)
  const open = active === provider
  const close = useCallback(() => setActive(undefined), [])
  useLayoutEffect(() => {
    if (!open) {
      setActive(undefined)
      return
    }
    closeCurrent?.()
    closeCurrent = close
    onExpanded?.(true)
    return () => {
      if (closeCurrent === close) closeCurrent = undefined
      onExpanded?.(false)
    }
  }, [open, onExpanded])
  if (provider === 'checking' || provider === 'off' || (provider === 'browser' && !browser)) return null
  const codex = provider === 'codex'
  return (
    <div
      className="model-aid"
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.stopPropagation()
      }}
    >
      <button
        type="button"
        className="inline-action"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setActive(open ? undefined : provider)}
      >
        <Sparkles aria-hidden size={15} /> {label} <ChevronDown aria-hidden size={13} />
      </button>
      <div id={id} hidden={!open}>
        {open &&
          (codex && (!canConnect() || state !== 'ready') ? (
            <div className="model-panel">
              <p role="status">
                {canConnect()
                  ? connection[state]
                  : 'This connector needs the local Lumen server. Choose another connector in Settings.'}
              </p>
              {canConnect() && (
                <button
                  className="inline-action"
                  type="button"
                  disabled={state === 'checking'}
                  onClick={refresh}
                >
                  Check connection
                </button>
              )}
            </div>
          ) : (
            children(codex, close)
          ))}
      </div>
    </div>
  )
}

export function Reveal<T>(request: Request<T> & { label: string }) {
  return (
    <ProviderToggle browser={!!request.action} label={request.label}>
      {(codex) => <Workbench key={String(codex)} codex={codex} {...request} />}
    </ProviderToggle>
  )
}

type LinkProps = { from: Note; candidates: Note[]; onReview: (to: Note, reason: string) => void }

export function LinkAdvisor({ from, candidates, onReview }: LinkProps) {
  const visible = useVisibility()
  const options = candidates.filter((n) => mainNote(n) && visible.note(n)).slice(0, limits.candidates)
  if (!options.length || !mainNote(from) || !visible.note(from)) return null
  return (
    <ProviderToggle browser label="Suggest a link with AI">
      {(codex) => (
        <LinkTask
          key={String(codex)}
          codex={codex}
          from={from}
          candidates={options}
          onReview={onReview}
        />
      )}
    </ProviderToggle>
  )
}

function mainNote(n: Note) {
  return (n.role ?? 'main') === 'main'
}

function useChoices(notes: Note[]) {
  const [excluded, skip] = useState<string[]>([])
  const options = notes.filter((n) => !excluded.includes(n.id))
  const picker = notes.length > 1 && (
    <fieldset className="model-choices">
      <legend>Main notes to compare</legend>
      {notes.map((note) => (
        <label key={note.id}>
          <input
            type="checkbox"
            checked={!excluded.includes(note.id)}
            onChange={(event) =>
              skip(
                event.target.checked ? excluded.filter((id) => id !== note.id) : [...excluded, note.id],
              )
            }
          />
          <span dir="auto">{clip(note.title, limits.title)}</span>
        </label>
      ))}
    </fieldset>
  )
  return { options, picker }
}

export function LinkTask({
  codex,
  from,
  candidates,
  onReview,
  placement,
  editor,
}: LinkProps & { codex: boolean; placement?: boolean; editor?: boolean }) {
  const { options, picker } = useChoices(candidates)
  const { fields, input } = notePreview(from, options)
  const [focus, setFocus] = useState('')
  const [dismissed, setDismissed] = useState('')
  const snapshot = JSON.stringify([from.id, fields, focus, placement])
  return (
    <Workbench
      codex={codex}
      key={from.id}
      snapshot={snapshot}
      instructionExample={placement ? 'Focus on the earlier idea' : 'Compare the assumptions'}
      disabled={!options.length}
      adjust={
        <>
          {!placement && (
            <label>
              Relationship
              <select value={focus} onChange={(event) => setFocus(event.target.value)}>
                <option value="">Any connection</option>
                <option>Counterexample</option>
                <option>Supporting idea</option>
                <option>Contrast</option>
                <option>Application</option>
              </select>
            </label>
          )}
          {picker}
        </>
      }
      input={
        <>
          {focus && <p>Relationship · {focus}</p>}
          {input}
        </>
      }
      action={
        options.length === 1 ? 'Look for a connection' : 'Compare ' + options.length + ' main notes'
      }
      share={noteDisclosure(options.length)}
      run={(signal, download, remote, instruction) => {
        setDismissed('')
        return suggestLink(
          fields,
          signal,
          download,
          remote
            ? (_kind, data, token) =>
                askCodex(
                  placement ? 'place' : 'link',
                  { ...data, instruction, relationship: focus || undefined },
                  token,
                )
            : undefined,
        )
      }}
      review={({ id, reason }) => {
        const selected = options.find((n) => n.id === id)
        if (dismissed === snapshot) return <span>Suggestion dismissed.</span>
        return (
          selected && (
            <>
              <span>{placement ? 'Possible starting point' : 'Suggested link'}</span>
              <b dir="auto">{selected.title}</b>
              <p dir="auto">{reason}</p>
              <div className="row wrap">
                <button
                  type="button"
                  className="btn small-btn"
                  onClick={() => onReview(selected, reason)}
                >
                  {placement ? 'Continue from this idea' : editor ? 'Add link to draft' : 'Review link'}{' '}
                  <ArrowRight aria-hidden size={14} />
                </button>
                <button type="button" className="inline-action" onClick={() => setDismissed(snapshot)}>
                  Dismiss
                </button>
              </div>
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
    body: clip(n.body, max),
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
  const visible = useVisibility()
  const pool = rows.length ? rows : fallback
  if (!enabled || !pool?.length || !visible.note(from)) return { list: rows }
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
  const options = pool.filter((row) => mainNote(row.n) && visible.note(row.n)).slice(0, resultLimit)
  if (!options.length) return { list: rows }
  const ranking = (
    <ProviderToggle label="Rank with AI">
      {() => (
        <Ranking
          from={from}
          options={options}
          fallback={!rows.length}
          onUse={(matches) => {
            setSelection({ from, rows: pool, matches })
            reset()
          }}
        />
      )}
    </ProviderToggle>
  )
  return { list: rows, ranking }
}
function Ranking({
  from,
  options: pool,
  fallback,
  onUse,
}: {
  from: Note
  options: Suggestion[]
  fallback: boolean
  onUse: (matches: Suggestion[]) => void
}) {
  const { options: chosen, picker } = useChoices(pool.map((row) => row.n))
  const options = pool.filter((row) => chosen.includes(row.n))
  const { fields, input } = notePreview(from, chosen)
  return (
    <Workbench
      codex
      instructionExample="Prioritize shared causes"
      adjust={picker}
      disabled={!options.length}
      share={noteDisclosure(options.length)}
      snapshot={JSON.stringify([from.id, fields])}
      input={
        <>
          <p>
            {!fallback
              ? 'Compare the local matches by meaning.'
              : 'No local matches. Compare the following candidates by meaning.'}
          </p>
          {input}
        </>
      }
      run={async (signal, _download, _remote, instruction) => {
        const candidates = fields.candidates.map(({ title, body }) => ({ title, body }))
        const reply = await askCodex('rank', { from: fields.from, candidates, instruction }, signal)
        if (!reply || Object.keys(reply).length !== 1) throw Error()
        const { slots } = reply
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
          <button type="button" className="btn small-btn" onClick={() => onUse(matches)}>
            Use this ranking
          </button>
        </>
      )}
    />
  )
}
