import { useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronRight, Eye, Feather, Layers, Link2, RotateCcw } from 'lucide-react'
import { useWorkspace } from '../context'
import { hold, discard, drafts, finishDraft, transientOnly } from '../drafts'
import { indexNotes } from '../links'
import { Body, Citation } from '../Notes'
import { LinkLabel } from '../LinkLabel'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { modifierKey, uid, editable } from '../utils'
import type { Note } from '../types'
import { mapLimit } from './model'
import {
  checkThought,
  keepThought,
  lenses,
  pairPrompt,
  pairDraft,
  revisit,
  startPair,
  type PairThought,
} from './pair'
import { enterMap, rememberStep, type MapBoard } from './workspace'

function contextFor(board: MapBoard, n: Note) {
  return board.structure.steps.find((s) => s.noteId === n.id)?.reason
}
function Compared({ note, board }: { note: Note; board: MapBoard }) {
  const { openNote } = useWorkspace()
  const reason = contextFor(board, note)
  return (
    <section className="compared-note">
      <h3>
        <button onClick={() => openNote(note.id)}>
          {note.title}
          <ChevronRight size={16} />
        </button>
      </h3>
      {reason && <p className="bridge-reason">{reason}</p>}
      {note.body && note.body !== note.title && <Body text={note.body} />}
      {note.source && <Citation source={note.source} />}
    </section>
  )
}

function initial(board: MapBoard, a: Note, b: Note) {
  const entry = drafts().find(
    (d) =>
      d.kind === 'note' &&
      d.bridge?.boardId === board.id &&
      d.bridge.first === a.id &&
      d.bridge.second === b.id,
  )
  if (entry?.kind === 'note' && entry.bridge) return { key: entry.key, thought: entry.bridge }
  return {
    key: uid(),
    thought: { ...startPair(board.id, a, b), addToMap: board.structure.steps.length < mapLimit },
  }
}
const outputs = [
  ['main', 'Main note', Feather],
  ['link', 'Link', Link2],
  ['card', 'Card only', Layers],
] as const

export function Thought({ board, a, b, next }: { board: MapBoard; a: Note; b: Note; next: () => void }) {
  const w = useWorkspace()
  const { data, store, show, write, toast } = w
  const [entry, set] = useState(() => initial(board, a, b))
  const { key } = entry
  const t = revisit(entry.thought, a, b)
  const [done, setDone] = useState<{ noteId: string; cardId?: string; added: boolean }>()
  // An edit arriving from another tab can change the evidence while
  // the learner is writing. Require comparison with that version too.
  const evidence = useMemo(
    () =>
      JSON.stringify(
        [a, b].map((n) => [n.title, n.body, n.source, n.links, n.descriptions, contextFor(board, n)]),
      ),
    [a, b, board],
  )
  const [reviewed, reveal] = useState<string>()
  const checked = reviewed === evidence
  const [problem, explain] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  const review = useRef<HTMLHeadingElement>(null)
  const message = useRef<HTMLParagraphElement>(null)
  const idx = indexNotes(data.notes)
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
      : 'Create card'
  const hasContent = (item: PairThought) =>
    !!(
      item.answer.trim() ||
      item.title.trim() ||
      item.label.trim() ||
      item.question !== pairPrompt(a, b, item.lens)
    )
  function change(fields: Partial<PairThought>) {
    const thought = { ...t, ...fields }
    const fallback = pairDraft(thought, a, b)
    set({ key, thought: fallback.bridge })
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
    setDone(undefined)
    set({ key: uid(), thought: { ...startPair(board.id, a, b), addToMap: canAdd } })
    reveal(undefined)
    explain('')
    requestAnimationFrame(() => area.current?.focus())
  }
  function clear() {
    if (!hasContent(t)) return reset()
    show({
      kind: 'confirm',
      title: 'Discard this response?',
      description:
        'This clears the draft for these two notes. Your saved writing and cards stay in place.',
      label: 'Discard response',
      action: reset,
    })
  }
  function save() {
    if (!checked) {
      reveal(evidence)
      requestAnimationFrame(() => review.current?.focus({ preventScroll: false }))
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
      rememberStep(store, board.id, a.id, b.id)
      write(() => result.data)
      setDone({ noteId: result.noteId, cardId: result.cardId, added: compose && submitted.addToMap })
      finishDraft(store, key, () =>
        toast(link ? 'Connection saved' : compose ? 'Main note saved' : 'Card saved'),
      )
      requestAnimationFrame(() => review.current?.focus())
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
    if (done) next()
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
                : 'Card created'
            : store.snapshot().status === 'saving'
              ? 'Saving your response…'
              : 'This response has not been saved'}
        </h2>
        <p>{t.answer}</p>
        <div className="row wrap">
          <button className="btn primary" onClick={() => next()}>
            Next pair
            <ArrowRight size={16} />
          </button>
          {compose && (
            <button className="btn" onClick={() => w.openNote(done.noteId)}>
              Open new note
            </button>
          )}
          {link && (
            <button className="btn" onClick={() => w.go('atlas', a.id)}>
              View link
            </button>
          )}
          {done.cardId && (
            <button className="btn" onClick={() => w.review({ ids: [done.cardId!], practice: true })}>
              Practice card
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
    <div
      className={checked ? 'pair-attempt comparing' : 'pair-attempt'}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
          e.preventDefault()
          if (!e.repeat) save()
        }
      }}
    >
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
      <div className="pair-response">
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
            {hasContent(t)
              ? transientOnly()
                ? 'Draft until reload'
                : 'Draft kept in this tab'
              : 'No grades or schedule changes'}
          </span>
          {hasContent(t) && (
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
                <small>Your note will link back to both ideas.</small>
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
                  Card question
                  <textarea
                    rows={2}
                    aria-label="Card question"
                    value={t.question}
                    onChange={(e) => change({ question: e.currentTarget.value })}
                    maxLength={4000}
                  />
                </label>
                <small>
                  Your explanation becomes the answer. The card will link to the{' '}
                  {compose ? 'new note' : 'first idea'}.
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
                reveal(undefined)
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
