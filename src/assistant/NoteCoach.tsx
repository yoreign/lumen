import { useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowLeft, Undo2 } from 'lucide-react'
import { useVisibility } from './visibility'
import { useSuggestions } from '../discovery/useSuggestions'
import { useTopicHub } from '../discovery/useTopicHub'
import { sourcesOf } from '../zettel/references'
import type { Note, NoteRole } from '../types'
import { askCodex } from './codex'
import {
  editorOffset,
  readReply,
  splitParts,
  splitReply,
  titleText,
  wording,
  type Split,
} from './guidance'
import { clip, limits } from './local'
import { LinkTask, ProviderToggle, Workbench } from './ModelAid'
import { useExcerpt } from './scope'

type Props = {
  draft: Partial<Note>
  selection?: { start: number; end: number }
  candidates?: Note[]
  onChange?: (patch: Partial<Note>) => void
  onSplit?: (suggestion: Split) => void
}

const labels: Record<NoteRole, string> = {
  main: 'Review main note',
  reference: 'Review comment',
  fleeting: 'Review fleeting note',
}
type Field = 'title' | 'body' | 'predecessor' | 'links'
type Undo = { field: Field; before: Partial<Note>; after: Partial<Note> }
export function NoteCoach({ draft, onChange, ...rest }: Props) {
  const visible = useVisibility()
  const [undo, remember] = useState<Undo>()
  const role = draft.role ?? 'main'
  if (!visible.note(draft) || !(draft.body?.trim() || draft.title?.trim())) return null
  function apply(patch: Partial<Note>) {
    const field = Object.keys(patch)[0] as Field
    remember({ field, before: { [field]: draft[field] }, after: patch })
    onChange?.(patch)
  }
  const undoable = undo && JSON.stringify(draft[undo.field]) === JSON.stringify(undo.after[undo.field])
  return (
    <>
      <ProviderToggle key={role + (draft.id ?? '')} codexLabel={labels[role]}>
        {() => <Review {...rest} draft={draft} onChange={onChange ? apply : undefined} />}
      </ProviderToggle>
      {undoable && (
        <div className="model-order" role="status">
          Suggestion in draft
          <button
            type="button"
            className="inline-action"
            onClick={() => {
              onChange?.(undo.before)
              remember(undefined)
            }}
          >
            <Undo2 size={14} aria-hidden />
            Undo suggestion
          </button>
        </div>
      )}
    </>
  )
}

const focuses = {
  main: 'One clear idea',
  reasoning: 'Reasoning',
  naming: 'Title',
  placement: 'Where it fits',
  evidence: 'Check a source',
  fleeting: 'Develop this thought',
  comment: 'Clarify my comment',
  interpretation: 'Check against passage',
}
type Focus = keyof typeof focuses
type Action = 'edit' | 'title' | 'split' | 'explore' | 'place' | 'link'
const followUps: Record<Action, string> = {
  edit: 'Suggest a small edit',
  title: 'Suggest a title',
  split: 'Preview split',
  explore: 'Explore this idea',
  place: 'Compare placements',
  link: 'Suggest links',
}

const examples: Record<Focus | Exclude<Action, 'link' | 'place'>, string> = {
  main: 'Ask which claims stand alone',
  reasoning: 'Challenge an assumption',
  naming: 'Focus on my main claim',
  placement: 'Ask what prompted this idea',
  evidence: 'Check the source of my claim',
  fleeting: 'Ask for a concrete example',
  comment: 'Ask what I would add',
  interpretation: 'Check my interpretation',
  edit: 'Keep my terminology',
  title: 'Use a short statement',
  split: 'Keep each example with its claim',
  explore: 'Test a counterexample',
}

function Review({ draft, selection, candidates, onChange, onSplit }: Props) {
  const visible = useVisibility()
  const body = draft.body ?? ''
  const role = draft.role ?? 'main'
  const title = clip(draft.title ?? '', limits.title)
  const start = selection ? editorOffset(body, selection.start) : 0
  const end = selection ? editorOffset(body, selection.end) : 0
  const useSelection = end > start && !!body.slice(start, end).trim()
  const text = useSelection ? body.slice(start, end) : body.trim() ? body : title
  const scope = useExcerpt(text, 3000, 'Note excerpt')
  const [chosen, choose] = useState<Focus>()
  const [citation, setCitation] = useState('')
  const [next, setNext] = useState<{ action?: Action; question: string }>()
  const [kept, keep] = useState(false)
  const sources = sourcesOf(draft).filter((source) => source.quote.trim() && visible.source(source))
  const source = sources.find((s) => citation && s.entryId === citation) ?? sources[0]
  const reference = useExcerpt(source?.quote ?? '', 1500, 'Source passage')
  const allowed: Focus[] =
    role === 'main'
      ? ['main', 'naming', 'reasoning', 'placement', ...(sources.length ? ['evidence' as const] : [])]
      : role === 'reference'
        ? sources.length
          ? ['interpretation', 'comment']
          : ['comment']
        : ['fleeting']
  const task = chosen && allowed.includes(chosen) ? chosen : allowed[0]
  const matching = task === 'evidence' || task === 'interpretation'
  const fields = {
    task,
    text: scope.value,
    title:
      !useSelection && !scope.selected && title && title !== scope.value && role === 'main'
        ? title
        : undefined,
    reference: matching ? reference.value : undefined,
  }
  useLayoutEffect(() => {
    setNext(undefined)
    keep(false)
  }, [
    body,
    draft.title,
    draft.predecessor,
    selection?.start,
    selection?.end,
    task,
    draft.id,
    source?.entryId,
    source?.quote,
  ])

  const first = (question: string) => {
    const maySplit =
      !kept &&
      onSplit &&
      (task === 'main' || task === 'reasoning') &&
      !useSelection &&
      !scope.partial &&
      splitParts(body).length > 1
    const mayConnect =
      role === 'main' &&
      !!candidates?.some((n) => n.id !== draft.id && visible.note(n) && (n.role ?? 'main') === 'main')
    const writing: Action[] = []
    const connections: Action[] = []
    if (maySplit) writing.push('split')
    if (onChange && role === 'main') writing.push('title')
    if (onChange && body.trim()) writing.push('edit')
    writing.push('explore')
    if (onChange && mayConnect) {
      if (!draft.id) connections.push('place')
      connections.push('link')
    }
    const actions = task === 'placement' ? [...connections, ...writing] : [...writing, ...connections]
    return (
      <>
        <b>A question for you</b>
        <p dir="auto">{question}</p>
        {kept && <p role="status">Keeping this idea together. Your draft is unchanged.</p>}
        <div className="model-actions">
          {maySplit && (
            <button type="button" className="inline-action" onClick={() => keep(true)}>
              Keep together
            </button>
          )}
          {actions.map((action) => (
            <button
              type="button"
              key={action}
              className="btn small-btn"
              onClick={() => setNext({ action, question })}
            >
              {followUps[action]}
            </button>
          ))}
        </div>
      </>
    )
  }

  if (next) {
    const { action, question } = next
    // Returning from a proposal should not require another model call. Keep
    // the question on screen only. The next request has its own instructions.
    if (!action)
      return (
        <div className="model-panel">
          <div className="model-result">{first(question)}</div>
          <button type="button" className="inline-action" onClick={() => setNext(undefined)}>
            Review another aspect
          </button>
        </div>
      )
    const back = () => setNext({ question })
    function apply(patch: Partial<Note>) {
      setNext(undefined)
      onChange?.(patch)
    }
    const controls = (
      <>
        <button type="button" className="inline-action" onClick={back}>
          <ArrowLeft size={14} aria-hidden />
          Back to review
        </button>
        <p dir="auto">{question}</p>
        <strong>{followUps[action]}</strong>
      </>
    )
    if (action === 'link' || action === 'place')
      return (
        <Related
          draft={draft}
          title={fields.title ?? ''}
          body={scope.value}
          controls={controls}
          placement={action === 'place'}
          candidates={candidates ?? []}
          apply={apply}
        />
      )
    const parts = action === 'split' ? splitParts(body) : undefined
    const at = (useSelection ? start : 0) + scope.start
    const send = parts
      ? { task: action, title: fields.title, parts }
      : { task: action, text: scope.value, title: action === 'explore' ? undefined : fields.title }
    return (
      <Workbench
        key={action}
        codex
        instructionExample={examples[action]}
        controls={controls}
        snapshot={JSON.stringify([send, body, at, draft.title])}
        share={parts ? 'the numbered parts of your draft' : 'the excerpt below'}
        input={
          <>
            {send.title && (
              <>
                <b>Title</b>
                <p dir="auto">{send.title}</p>
              </>
            )}
            {parts ? (
              <ol>
                {parts.map((part, i) => (
                  <li key={i} dir="auto">
                    {part}
                  </li>
                ))}
              </ol>
            ) : (
              <p dir="auto">{scope.value}</p>
            )}
          </>
        }
        run={async (signal, _download, _remote, instruction) => {
          const reply = await askCodex('coach', { ...send, instruction }, signal)
          if (parts) return { kind: 'split' as const, ...splitReply(reply, parts) }
          if (action === 'edit')
            return { kind: 'edit' as const, ...wording(reply, scope.value, body.slice(0, at)) }
          if (action === 'title') {
            const result = readReply(reply, { title: 96, reason: 240 })
            return { kind: 'title' as const, title: titleText(result.title), reason: result.reason }
          }
          return { kind: 'explore' as const, text: readReply(reply, { feedback: 720 }).feedback }
        }}
        review={(result) => {
          if (result.kind === 'explore')
            return (
              <>
                <b>A possibility to test</b>
                <p dir="auto">{result.text}</p>
              </>
            )
          return (
            <>
              <p dir="auto">{result.reason}</p>
              {result.kind === 'title' && (
                <>
                  <b dir="auto">{result.title}</b>
                  <button
                    type="button"
                    className="btn small-btn"
                    disabled={result.title === draft.title}
                    onClick={() => apply({ title: result.title })}
                  >
                    Use title in draft
                  </button>
                </>
              )}
              {result.kind === 'edit' && result.before && result.after && result.at !== undefined && (
                <>
                  <p dir="auto">
                    <del>{result.before}</del>
                  </p>
                  <p dir="auto">
                    <ins>{result.after}</ins>
                  </p>
                  <button
                    type="button"
                    className="btn small-btn"
                    onClick={() => {
                      const start = at + result.at
                      apply({
                        body:
                          body.slice(0, start) + result.after + body.slice(start + result.before.length),
                      })
                    }}
                  >
                    Use edit in draft
                  </button>
                </>
              )}
              {result.kind === 'split' && result.split && (
                <>
                  <ol>
                    <li>{result.split.first.title}</li>
                    <li>{result.split.second.title}</li>
                  </ol>
                  <button
                    type="button"
                    className="btn small-btn"
                    onClick={() => {
                      back()
                      onSplit?.(result.split)
                    }}
                  >
                    Review both main notes
                  </button>
                </>
              )}
              <button type="button" className="inline-action" onClick={back}>
                Dismiss
              </button>
            </>
          )
        }}
      />
    )
  }
  return (
    <Workbench
      codex
      instructionExample={examples[task]}
      key={task}
      controls={
        <>
          {allowed.length > 1 && (
            <div className="model-fields">
              <label>
                Review focus
                <select value={task} onChange={(event) => choose(event.target.value as Focus)}>
                  {allowed.map((key) => (
                    <option key={key} value={key}>
                      {focuses[key]}
                    </option>
                  ))}
                </select>
              </label>
              {matching && sources.length > 1 && (
                <label>
                  Passage
                  <select
                    value={source?.entryId ?? ''}
                    onChange={(event) => setCitation(event.target.value)}
                  >
                    {sources.map((s, i) => (
                      <option key={i} value={s.entryId}>
                        {i + 1}. {clip(s.quote, 60)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
          <p>
            {useSelection ? 'Reviewing only the selected text. ' : ''}Start with a question. Request
            suggestions afterward.
          </p>
        </>
      }
      adjust={
        <>
          {scope.adjust}
          {matching && reference.adjust}
        </>
      }
      snapshot={JSON.stringify([fields, body, draft.title, scope.start, citation])}
      input={
        <>
          {fields.title && (
            <>
              <b>Title</b>
              <p dir="auto">{fields.title}</p>
            </>
          )}
          <b>{useSelection ? 'My selection' : 'My writing'}</b>
          <p dir="auto">{fields.text}</p>
          {scope.notice}
          {matching && (
            <>
              <b>Passage</b>
              <p dir="auto">{reference.value}</p>
              {reference.notice}
            </>
          )}
        </>
      }
      share={matching ? 'your writing and the chosen passage' : 'your writing below'}
      run={async (signal, _download, _remote, instruction) => {
        keep(false)
        const reply = await askCodex('coach', { ...fields, instruction }, signal)
        return readReply(reply, { question: 240 }).question
      }}
      review={first}
    />
  )
}

// Scan only after a writer asks for a placement or a link. Use the same
// bounded, local ranking as Discover; only the reviewed shortlist can leave.
function Related({
  draft,
  title,
  body,
  placement,
  controls,
  candidates,
  apply,
}: {
  draft: Partial<Note>
  title: string
  body: string
  placement: boolean
  controls: ReactNode
  candidates: Note[]
  apply: (patch: Partial<Note>) => void
}) {
  const [query, search] = useState('')
  const visible = useVisibility()
  const [from, all] = useMemo<[Note, Note[]]>(() => {
    const start: Note = {
      id: draft.id ?? '/draft',
      title,
      body,
      tags: draft.tags ?? [],
      links: placement ? [] : (draft.links ?? []),
      created: 0,
      updated: 0,
    }
    return [
      start,
      [
        start,
        ...candidates.filter(
          (n) =>
            n.id !== start.id &&
            visible.note(n) &&
            n.id !== draft.predecessor &&
            (n.role ?? 'main') === 'main',
        ),
      ],
    ]
  }, [title, body, draft.tags, draft.links, draft.id, draft.predecessor, candidates, visible, placement])
  const ranked = useSuggestions(from, all, 'all')
  const { found, filterHub } = useTopicHub(ranked, () => search(''))
  const match = query.trim().toLowerCase()
  const choices = found
    ?.filter((row) => !match || row.n.title.toLowerCase().includes(match))
    .slice(0, limits.candidates)
    .map((row) => row.n)
  const searchField = (
    <label>
      Find a main note
      <input
        type="search"
        value={query}
        onChange={(event) => search(event.target.value)}
        placeholder="Narrow by title"
      />
    </label>
  )
  return (
    <div className="model-related">
      <div
        className="model-panel"
        onKeyDown={(e) => {
          if (e.key !== 'Escape') e.stopPropagation()
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
        }}
      >
        {controls}
        <div className="model-fields">
          {searchField}
          {filterHub && <label>Topic scope{filterHub}</label>}
        </div>
      </div>
      {!choices?.length ? (
        <p role="status">{ranked ? 'No other main notes match.' : 'Comparing main notes locally…'}</p>
      ) : (
        <LinkTask
          codex
          editor
          placement={placement}
          from={from}
          candidates={choices}
          onReview={(note) =>
            apply(
              placement
                ? { predecessor: note.id }
                : { links: [...new Set([...(draft.links ?? []), note.id])] },
            )
          }
        />
      )}
    </div>
  )
}
