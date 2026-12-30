import { useContext, useMemo, useState } from 'react'
import { ArrowRight, ArrowLeftRight, ChevronRight, Layers, Search, Tags, Trash2 } from 'lucide-react'
import { color, useWorkspace } from './context'
import { EditControls } from './EditGuard'
import { describe, describedText, descriptionFor, existingLinkCard } from './descriptions'
import { indexIdeas, indexNotes } from './links'
import { titleMatches } from './search'
import { afterSave } from './drafts'
import { modifierKey } from './utils'
import type { Note } from './types'
import './describe.css'

const suggestions = [
  'explains',
  'supports',
  'contrasts with',
  'depends on',
  'is an example of',
  'challenges',
]
function Editor({
  a,
  b,
  reverse,
  proposed,
  onCreated,
}: {
  a: Note
  b: Note
  reverse?: () => void
  proposed?: string
  onCreated?: () => void
}) {
  const { data, write, show, toast, store } = useWorkspace()
  const { ask, cancel } = useContext(EditControls)
  const original = indexNotes(data.notes).labels.get(a.id + '/' + b.id)
  const [label, setLabel] = useState(original?.label ?? '')
  const creating = proposed !== undefined
  const initialReason = proposed ?? original?.reason ?? ''
  const [reason, setReason] = useState(initialReason)
  const [make, setMake] = useState(false)
  const prompt = 'How does “' + a.title + '” relate to “' + b.title + '”?'
  const [question, setQuestion] = useState(prompt)
  const dirty = label !== (original?.label ?? '') || reason !== initialReason || question !== prompt
  const valid = !!label.trim() && (!make || !!question.trim())
  const answer = describedText(a, b, { to: b.id, label: label.trim(), reason: reason.trim() })
  const existing = make && valid && existingLinkCard(data, a.id, question, answer)
  function save(remove = false) {
    write((d) =>
      describe(
        d,
        a.id,
        b.id,
        remove ? undefined : { label, reason },
        make && !remove ? question : undefined,
        creating,
      ),
    )
    if (creating && !remove) onCreated?.()
    afterSave(store, () =>
      toast(
        remove
          ? 'Description removed'
          : existing
            ? 'Link saved · existing flashcard unchanged'
            : make
              ? 'Link described and flashcard saved'
              : creating
                ? 'Link added'
                : 'Link described',
      ),
    )
    show(null)
  }
  return (
    <form
      className="describe-link stack"
      data-unsaved={dirty}
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) save()
      }}
    >
      <h2>{creating ? 'Review a new link' : 'Describe the link'}</h2>
      {creating && (
        <p className="muted">
          {proposed
            ? 'The explanation is an AI suggestion. Check both notes and edit it before deciding. '
            : 'Choose how the first idea relates to the second. '}
          Saving adds a link in the first note and a backlink in the second.
        </p>
      )}
      <div className="describe-pair">
        <p>
          <i className="dot" style={{ background: color(a.tags[0]) }} />
          {a.title}
        </p>
        <label className="row">
          <ArrowRight size={18} />
          <input
            autoFocus
            data-initial-focus
            aria-label="Relationship"
            maxLength={60}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Type a relationship…"
          />
          {reverse && !dirty && (
            <button
              className="icon-btn"
              type="button"
              title="Describe the link in the other direction"
              aria-label="Reverse direction"
              onClick={reverse}
            >
              <ArrowLeftRight size={16} />
            </button>
          )}
        </label>
        <p>
          <i className="dot" style={{ background: color(b.tags[0]) }} />
          {b.title}
        </p>
      </div>
      {creating && (
        <details className="proposed-bodies" open>
          <summary>Check both notes</summary>
          {[a, b].map((n) => (
            <div key={n.id}>
              <strong>{n.title}</strong>
              <p dir="auto" tabIndex={0}>
                {n.body.trim() ||
                  (n.source?.quote.trim() ? 'Source passage · ' + n.source.quote : 'Title only')}
              </p>
            </div>
          ))}
        </details>
      )}
      <div className="row wrap description-presets" role="group" aria-label="Use a phrase">
        {suggestions.map((s) => (
          <button key={s} type="button" aria-pressed={label === s} onClick={() => setLabel(s)}>
            {s}
          </button>
        ))}
      </div>
      <label className="describe-field">
        Why are these connected? (optional)
        <textarea
          rows={3}
          value={reason}
          maxLength={4000}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Add a mechanism, a counterexample or a reason to be cautious."
        />
      </label>
      <label className="row">
        <input type="checkbox" checked={make} onChange={(e) => setMake(e.target.checked)} />
        Also create a flashcard
      </label>
      {make && (
        <>
          <label className="describe-field">
            Review question
            <input value={question} onChange={(e) => setQuestion(e.target.value)} />
          </label>
          {existing && (
            <p role="status">
              This flashcard already exists in “{existing.deck}”. Its schedule will stay the same.
            </p>
          )}
          {label.trim() && (
            <div className="describe-preview" role="region" aria-label="Review answer" tabIndex={0}>
              <small className="row">
                <Layers size={14} /> Answer · {existing ? existing.deck : 'Connections'} deck
              </small>
              {answer}
            </div>
          )}
        </>
      )}
      <div className="between wrap">
        {original ? (
          <button
            type="button"
            className="icon-btn danger-text"
            title="Remove description"
            aria-label="Remove description"
            onClick={() => {
              ask({
                kind: 'confirm',
                title: 'Remove description?',
                description:
                  'This leaves the two notes linked. Saved flashcards keep their original answers.',
                label: 'Remove description',
                action: () => save(true),
              })
            }}
          >
            <Trash2 size={17} />
          </button>
        ) : (
          <small className="muted">{modifierKey} + Enter</small>
        )}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={cancel}>
            Cancel
          </button>
          <button className="btn primary" disabled={!valid} type="submit">
            {make && !existing ? 'Save and add flashcard' : creating ? 'Save link' : 'Save description'}
          </button>
        </div>
      </div>
    </form>
  )
}

export function DescribeLink({
  from,
  to,
  directed,
  proposed,
  onCreated,
}: {
  from: string
  to?: string
  directed?: boolean
  proposed?: string
  onCreated?: () => void
}) {
  const { data, page } = useWorkspace()
  const { byId, adjacent, outgoing } = indexNotes(data.notes)
  const ideasOnly = page === 'atlas' || page === 'maps' || proposed !== undefined
  const [target, select] = useState(to)
  const [flip, turn] = useState(false)
  const [term, set] = useState('')
  const choices = useMemo(
    () =>
      Array.from(adjacent.get(from) ?? [])
        .filter((id) => !ideasOnly || indexIdeas(data.notes).byId.has(id))
        .map((id) => byId.get(id)!),
    [from, adjacent, byId, ideasOnly, data.notes],
  )
  const a = byId.get(from)
  const b = target ? byId.get(target) : undefined
  if (proposed !== undefined) {
    if (
      !a ||
      !b ||
      a === b ||
      !indexIdeas(data.notes).byId.has(a.id) ||
      !indexIdeas(data.notes).byId.has(b.id)
    )
      return <p>This pair is no longer available.</p>
    if (indexIdeas(data.notes).adjacent.get(a.id)?.has(b.id))
      return <p>These notes already have a connection. Check the link in Main notes before editing.</p>
    return (
      <Editor
        a={flip ? b : a}
        b={flip ? a : b}
        proposed={proposed}
        onCreated={onCreated}
        reverse={() => turn(!flip)}
        key={String(flip)}
      />
    )
  }
  if (!a || !choices.length)
    return <p>Connect this idea to another note to describe their relationship.</p>
  const matches = titleMatches(choices, term, 51)
  if (!b || !choices.includes(b))
    return (
      <section className="describe-link stack">
        <h2>Choose a connection</h2>
        <p className="muted">Explain how another idea relates to “{a.title}”.</p>
        <label className="field-search row">
          <Search size={16} />
          <input
            data-initial-focus
            aria-label="Find a connection"
            value={term}
            placeholder="Find a connection…"
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && e.key === 'Enter' && matches[0]) select(matches[0].id)
            }}
          />
        </label>
        <div className="description-choices">
          {matches.slice(0, 50).map((n) => (
            <button className="row" key={n.id} onClick={() => select(n.id)}>
              <i className="dot" style={{ background: color(n.tags[0]) }} />
              <span className="truncate grow">{n.title}</span>
              {descriptionFor(data.notes, a.id, n.id) && <Tags size={15} />}
              <ChevronRight size={15} />
            </button>
          ))}
          {!matches.length && <p>No matching titles.</p>}
          {matches.length > 50 && <small>Showing the first 50. Type to narrow results.</small>}
        </div>
      </section>
    )
  const forward = outgoing.get(from)!.includes(b)
  const twoWay = forward && outgoing.get(b.id)!.includes(a)
  const reversed =
    (!forward || (!directed && !!descriptionFor(data.notes, a.id, b.id)?.reverse)) !== flip
  return (
    <Editor
      key={reversed ? b.id : a.id}
      a={reversed ? b : a}
      b={reversed ? a : b}
      reverse={twoWay ? () => turn(!flip) : undefined}
    />
  )
}
