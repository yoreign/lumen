import { Placement } from '../zettel/Placement'
import { sourcesOf } from '../zettel/references'
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ArrowRight, Check, ChevronRight, Eye, Feather, Layers, Link2, RotateCcw } from 'lucide-react'
import { useWorkspace } from '../context'
import { hold, discard, drafts, finishDraft, transientOnly } from '../drafts'
import { indexIdeas } from '../links'
import { Body, Citation } from '../Notes'
import { LinkLabel } from '../LinkLabel'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { modifierKey, uid, editable } from '../utils'
import type { Store } from '../store'
import type { Note } from '../types'
import { mapLimit } from './model'
import {
  checkThought,
  keepThought,
  lenses,
  pairPrompt,
  pairDraft,
  pairEvidence,
  pairReason,
  revisit,
  startPair,
  type PairThought,
} from './pair'
import { enterMap, rememberStep, type MapBoard, type PairDraft } from './workspace'

function Compared({ note, board }: { note: Note; board: MapBoard }) {
  const { openNote, openSource } = useWorkspace()
  const reason = pairReason(board, note)
  return (
    <section className="compared-note">
      <h3>
        <button onClick={() => openNote(note.id)}>
          {note.title}
          <ChevronRight size={16} />
        </button>
      </h3>
      {reason && <p className="bridge-reason">{reason}</p>}
      {note.body && note.body !== note.title && (
        <Body text={note.body} sources={sourcesOf(note)} onSource={openSource} />
      )}
      {sourcesOf(note).map((source, i) => (
        <Citation key={source.entryId ?? i} source={source} />
      ))}
    </section>
  )
}

// Back from a citation should return to comparison. Never put evidence in
// history or the draft, or reveal it on a new visit, pair, or draft.
type Comparison = { scope: string; evidence: string; empty?: PairThought }
const comparisons = new WeakMap<Store, Comparison>()
function comparisonScope(visit: number, board: MapBoard, a: Note, b: Note, draft?: string) {
  return JSON.stringify([visit, board.id, a.id, b.id, draft])
}
function initial(store: Store, visit: number, board: MapBoard, a: Note, b: Note, key?: string) {
  const entries = drafts().filter(
    (d) =>
      d.kind === 'note' &&
      d.bridge?.boardId === board.id &&
      d.bridge.first === a.id &&
      d.bridge.second === b.id,
  )
  const entry = entries.find((d) => d.key === key) ?? entries[0]
  const last = comparisons.get(store)
  const resume = last?.scope === comparisonScope(visit, board, a, b, entry?.key) ? last : undefined
  const held = entry?.kind === 'note' ? entry.bridge : undefined
  const thought = held ??
    resume?.empty ?? {
      ...startPair(board.id, a, b),
      addToMap: board.structure.steps.length < mapLimit,
    }
  return {
    key: entry?.key ?? uid(),
    thought,
    reviewed: resume?.evidence,
  }
}
const outputs = [
  ['main', 'Main note', Feather],
  ['link', 'Link', Link2],
  ['card', 'Flashcard only', Layers],
] as const

type ThoughtProps = {
  board: MapBoard
  draft?: PairDraft
  a: Note
  b: Note
  next?: () => void
  addedStep: RefObject<string | undefined>
}
export function Thought({ board, a, b, next, addedStep, draft }: ThoughtProps) {
  const w = useWorkspace()
  const { data, store, show, write, toast } = w
  const [visit] = useState<number>(() => history.state?.key ?? 0)
  const [entry, set] = useState(() => initial(store, visit, board, a, b, draft?.key))
  const { key, reviewed } = entry
  function remember(attempt = key) {
    rememberStep(store, board.id, a.id, b.id, { key: attempt, request: draft?.request })
  }
  const t = revisit(entry.thought, a, b)
  const [done, setDone] = useState<{ noteId: string; cardId?: string; added: boolean }>()
  // An edit arriving from another tab can change the evidence while
  // the learner is writing. Require comparison with that version too.
  const evidence = useMemo(() => pairEvidence(board, a, b, data.books), [board, a, b, data.books])
  const checked = reviewed === evidence
  const [problem, explain] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  const response = useRef<HTMLDivElement>(null)
  const review = useRef<HTMLHeadingElement>(null)
  const message = useRef<HTMLParagraphElement>(null)
  const idx = indexIdeas(data.notes)
  const prior = idx.labels.get(a.id + '/' + b.id)
  const connected = idx.adjacent.get(a.id)?.has(b.id)
  const compose = t.output === 'main'
  const link = t.output === 'link'
  const canAdd = board.structure.steps.length < mapLimit
  const card = t.output === 'card' || t.makeCard
  const button = compose
    ? 'Save main note'
    : link
      ? prior
        ? 'Update link'
        : 'Save link'
      : 'Create flashcard'
  const hasContent = (item: PairThought) =>
    !!(
      item.answer.trim() ||
      item.title.trim() ||
      item.label.trim() ||
      item.question !== pairPrompt(a, b, item.lens)
    )
  const written = hasContent(t)
  const scope = comparisonScope(visit, board, a, b, written ? key : undefined)
  const empty = written ? undefined : entry.thought
  useLayoutEffect(() => {
    if (reviewed && !done) comparisons.set(store, { scope, evidence: reviewed, empty })
    else comparisons.delete(store)
  }, [store, scope, reviewed, empty, done])
  useLayoutEffect(() => {
    addedStep.current = done?.added ? done.noteId : undefined
    if (checked || done) review.current?.focus()
  }, [checked, done, addedStep])
  function change(fields: Partial<PairThought>) {
    const thought = { ...t, ...fields }
    const fallback = pairDraft(thought, a, b)
    set({ ...entry, thought: fallback.bridge })
    explain('')
    // Keep a portable note draft as a fallback if either source or the map
    // disappears while this tab is away. Never make a card on interruption.
    if (hasContent(thought))
      hold({
        key,
        kind: 'note',
        ...fallback,
      })
    else discard(key)
  }
  function reset() {
    if (!done) discard(key)
    const fresh = uid()
    remember(fresh)
    setDone(undefined)
    set({ key: fresh, thought: { ...startPair(board.id, a, b), addToMap: canAdd }, reviewed: undefined })
    explain('')
    requestAnimationFrame(() => area.current?.focus())
  }
  function clear() {
    if (!written) return reset()
    show({
      kind: 'confirm',
      title: 'Discard this response?',
      description:
        'This clears the draft for these two notes. Your saved writing and flashcards stay in place.',
      label: 'Discard response',
      action: reset,
    })
  }
  function save() {
    if (!checked) {
      remember()
      set({ ...entry, reviewed: evidence })
      return
    }
    const submitted = { ...t, addToMap: canAdd && t.addToMap }
    const error = checkThought(data, submitted)
    if (error) {
      explain(error)
      requestAnimationFrame(() => message.current?.focus())
      return
    }
    const apply = () => {
      if (data !== store.snapshot().data)
        return toast('The library changed. Check this pair before saving again.')
      const result = keepThought(data, submitted)
      if (compose) {
        const { id, created, title } = result.data.notes.findLast((n) => n.id === result.noteId)!
        hold({
          key,
          kind: 'note',
          ...pairDraft(submitted, a, b),
          claim: { id, created, title, cardId: result.cardId },
        })
      }
      remember()
      write(() => result.data)
      setDone({ noteId: result.noteId, cardId: result.cardId, added: compose && submitted.addToMap })
      finishDraft(store, key, () =>
        toast(link ? 'Connection saved' : compose ? 'Main note saved' : 'Flashcard saved'),
      )
    }
    if (link && prior && (prior.label !== t.label.trim() || prior.reason !== t.answer.trim())) {
      show({
        kind: 'confirm',
        title: 'Replace the link explanation?',
        description:
          'Your new wording will replace “' +
          prior.label +
          '” from the first note to the second. The previous version stays in note history.',
        label: 'Update link',
        tone: 'primary',
        action: apply,
      })
    } else apply()
  }
  useStudyKeys(w.active, (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !done) {
      const target = e.target
      if (
        target !== document.body &&
        target !== document.documentElement &&
        target !== review.current &&
        !(target instanceof Node && response.current?.contains(target))
      )
        return
      e.preventDefault()
      if (!e.repeat) save()
      return
    }
    if (
      e.key !== ' ' ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      editable(e.target) ||
      e.target instanceof HTMLButtonElement
    )
      return
    e.preventDefault()
    if (e.repeat) return
    if (done) next?.()
    else area.current?.focus()
  })
  const saved = store.snapshot().status === 'saved'
  if (done)
    return (
      <section className="thought-done">
        <Check size={24} />
        <h2 tabIndex={-1} ref={review}>
          {saved
            ? compose
              ? 'Main note linked to both ideas'
              : link
                ? 'Link recorded'
                : 'Flashcard created'
            : store.snapshot().status === 'saving'
              ? 'Saving your response…'
              : 'This response has not been saved'}
        </h2>
        <p>{t.answer}</p>
        <div className="row wrap">
          {next && (
            <button className="btn primary" onClick={() => next()}>
              Next pair
              <ArrowRight size={16} />
            </button>
          )}
          {compose && (
            <button className="btn" onClick={() => w.openNote(done.noteId)}>
              Open new main note
            </button>
          )}
          {link && (
            <button className="btn" onClick={() => w.go('atlas', a.id)}>
              View link
            </button>
          )}
          {done.cardId && (
            <button className="btn" onClick={() => w.review({ ids: [done.cardId!], practice: true })}>
              Practice flashcard
            </button>
          )}
          <button
            className="inline-action"
            onClick={() => enterMap(w, board.id, done.added ? done.noteId : a.id)}
          >
            Back to map
          </button>
          <button className="inline-action" onClick={reset}>
            Try again
          </button>
        </div>
      </section>
    )
  return (
    <div className={checked ? 'pair-attempt comparing' : 'pair-attempt'}>
      {checked && (
        <div className="pair-evidence">
          <h2 tabIndex={-1} ref={review}>
            Check your explanation
          </h2>
          {connected && (
            <div className="existing-tie">
              <Link2 size={15} />
              <div>
                Already linked
                <LinkLabel here={a} there={b} reason />
              </div>
            </div>
          )}
          <Compared note={a} board={board} />
          <Compared note={b} board={board} />
        </div>
      )}
      <div className="pair-response" ref={response}>
        {reviewed && !checked && (
          <p role="status">
            These ideas changed while you were writing. Compare the updated notes before saving.
          </p>
        )}
        {!checked && (
          <div role="group" aria-label="Thinking prompt" className="bridge-options">
            {(['explain', 'limit', 'apply'] as const).map((lens, i) => (
              <button
                key={lens}
                aria-pressed={t.lens === lens}
                onClick={() => {
                  const update = t.question === pairPrompt(a, b, t.lens)
                  change({ lens, question: update ? pairPrompt(a, b, lens) : t.question })
                  area.current?.focus()
                }}
              >
                {['Explain', 'Find a limit', 'Apply'][i]}
              </button>
            ))}
          </div>
        )}
        <label htmlFor="relate-response" className="pair-question">
          {checked ? 'Revise in your own words' : lenses[t.lens]}
          <kbd aria-hidden>Space</kbd>
        </label>
        <textarea
          id="relate-response"
          ref={area}
          aria-label="Your explanation"
          aria-keyshortcuts="Space"
          rows={checked ? 5 : 4}
          maxLength={24000}
          value={t.answer}
          placeholder="Start with a sentence, a counterexample or a question…"
          onChange={(e) => change({ answer: e.currentTarget.value })}
        />
        <div className="between wrap answer-status">
          <span>
            {written
              ? transientOnly()
                ? 'Draft until reload'
                : 'Draft kept in this tab'
              : 'No grades or schedule changes'}
          </span>
          {written && (
            <button type="button" className="inline-action" onClick={clear}>
              <RotateCcw size={13} />
              Clear
            </button>
          )}
        </div>
        {checked && (
          <>
            <h3>Keep this as</h3>
            <div className="bridge-options" role="group" aria-label="Save as">
              {outputs.map(([output, name, Icon]) => (
                <button
                  key={output}
                  aria-pressed={t.output === output}
                  onClick={() => change({ output, addToMap: canAdd && t.addToMap })}
                >
                  <Icon size={15} />
                  {name}
                </button>
              ))}
            </div>
            {compose && (
              <>
                <label>
                  Claim title <span className="muted">· optional</span>
                  <input
                    placeholder="Use the first line"
                    value={t.title}
                    onChange={(e) => change({ title: e.currentTarget.value })}
                    maxLength={500}
                  />
                </label>
                <small>Your main note will link back to both ideas.</small>
                <Placement
                  predecessor={t.predecessor}
                  onChange={(predecessor) => change({ predecessor })}
                />
                <label className="row">
                  <input
                    type="checkbox"
                    disabled={!canAdd}
                    checked={canAdd && t.addToMap}
                    onChange={(e) => change({ addToMap: e.currentTarget.checked })}
                  />
                  Add to map{canAdd ? '' : ' · full'}
                </label>
              </>
            )}
            {link && (
              <>
                <label>
                  First idea → second idea
                  <input
                    aria-label="Relationship"
                    maxLength={60}
                    value={t.label}
                    placeholder="e.g. complicates"
                    onChange={(e) => change({ label: e.currentTarget.value })}
                  />
                </label>
                <small>
                  {prior
                    ? 'Update the existing explanation in the first note.'
                    : 'Your explanation will appear on the outgoing link and the backlink.'}
                </small>
              </>
            )}
            {t.output !== 'card' && (
              <label className="row">
                <input
                  type="checkbox"
                  checked={t.makeCard}
                  onChange={(e) => change({ makeCard: e.currentTarget.checked })}
                />
                Also make a flashcard
              </label>
            )}
            {card && (
              <>
                <label>
                  Flashcard question
                  <textarea
                    rows={2}
                    aria-label="Flashcard question"
                    value={t.question}
                    onChange={(e) => change({ question: e.currentTarget.value })}
                    maxLength={4000}
                  />
                </label>
                <small>
                  Your explanation becomes the answer. The flashcard will link to the{' '}
                  {compose ? 'new main note' : 'first idea'}.
                </small>
              </>
            )}
          </>
        )}
        {problem && (
          <p role="alert" className="danger-text" ref={message} tabIndex={-1}>
            {problem}
          </p>
        )}
        <div className="pair-end row wrap">
          {checked && (
            <button
              className="btn"
              onClick={() => {
                set({ ...entry, reviewed: undefined })
                area.current?.focus()
              }}
            >
              Hide notes
            </button>
          )}
          <button className="btn primary" onClick={save} aria-keyshortcuts="Control+Enter Meta+Enter">
            {checked ? <Check size={17} /> : <Eye size={17} />}
            {checked ? button : 'Compare notes'}
            <kbd aria-hidden>{modifierKey} ↵</kbd>
          </button>
        </div>
      </div>
    </div>
  )
}
