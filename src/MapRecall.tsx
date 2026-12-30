import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, Circle, Image, Layers, Network, NotebookPen, Waypoints } from 'lucide-react'
import { color, useWorkspace } from './context'
import { indexIdeas, normalize } from './links'
import { cardsForNotes } from './maps/model'
import { canPractice } from './recall/scheduler'
import { editable, modifierKey } from './utils'
import type { Note } from './types'
import './mapRecall.css'

const batchSize = 6
const maxCheck = batchSize * 2

function RecallDiagram({
  root,
  branches,
  checked,
  shown,
  toggle,
}: {
  root: Note
  branches: Note[]
  checked: Set<string>
  shown: boolean
  toggle: (id: string) => void
}) {
  const nodes = branches.map((note, index) => {
    const left = index % 2 === 0
    const count = left ? Math.ceil(branches.length / 2) : Math.floor(branches.length / 2)
    const y = (Math.floor(index / 2) + 0.5) / count
    return { note, x: left ? 16.5 : 83.5, y: y * 100, shade: color(note.tags[0]) }
  })
  return (
    <div
      className="recall-diagram"
      style={{ '--rows': Math.max(2, Math.ceil(branches.length / 2)) } as React.CSSProperties}
    >
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
        {nodes.map(({ note, x, y, shade }) => (
          <path
            key={note.id}
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeWidth={2}
            d={`M50,50 C${x},50 50,${y} ${x},${y}`}
            stroke={shown ? shade : '#aca79a'}
            strokeDasharray={shown ? 'none' : '4 4'}
          />
        ))}
      </svg>
      <div className="recall-origin">
        <span>{root.title}</span>
      </div>
      {nodes.map(({ note, x, y, shade }, index) => {
        const done = checked.has(note.id)
        const position = { left: x + '%', top: y + '%' }
        return shown ? (
          <button
            className="recall-branch"
            key={note.id}
            style={position}
            aria-pressed={done}
            onClick={() => toggle(note.id)}
            title={note.title}
          >
            {done ? (
              <Check size={17} strokeWidth={2.5} />
            ) : (
              <Circle size={12} style={{ color: shade, fill: shade }} />
            )}
            <span>{note.title}</span>
            <kbd aria-hidden="true">{index + 1}</kbd>
          </button>
        ) : (
          <div className="recall-missing" key={note.id} style={position} aria-hidden="true">
            <span>0{index + 1}</span>
            <i />
          </div>
        )
      })}
    </div>
  )
}

export default function MapRecall({ id }: { id: string }) {
  const { data, edit, show, review } = useWorkspace()
  const [page, setPage] = useState(0)
  const [answer, write] = useState('')
  const [shown, reveal] = useState(false)
  const [focusId, focus] = useState<string>()
  const [checked, mark] = useState(new Set<string>())
  const index = indexIdeas(data.notes)
  const root = index.byId.get(id)
  const all = useMemo(() => {
    const neighbors = index.adjacent.get(id)
    return data.notes.filter((n) => neighbors?.has(n.id))
  }, [data.notes, index, id])
  const [sample, setSample] = useState<Note[]>()
  const connected = useMemo(() => sample ?? all.slice(0, maxCheck), [sample, all])
  const hub = all.length > maxCheck
  const branches = connected.slice(page * batchSize, (page + 1) * batchSize)
  const missed = useMemo(() => connected.filter((n) => !checked.has(n.id)), [connected, checked])
  const { available, existing, cards } = useMemo(() => {
    const available = new Set<string>()
    const existing = new Set<string>()
    const linked = shown
      ? cardsForNotes(
          data,
          missed.map((n) => n.id),
          undefined,
          (id, card) => {
            existing.add(id)
            if (canPractice(card)) available.add(id)
          },
        )
      : []
    return { available, existing, cards: linked.filter((c) => canPractice(c)) }
  }, [shown, missed, data.notes, data.cards])
  const missing = missed.filter((n) => !existing.has(n.id))
  // Prefer a branch with no existing card. A buried or suspended card is
  // different from a missing one. Show both states to avoid duplicate work.
  const subject = missed.find((n) => n.id === focusId) ?? missing[0] ?? missed[0]
  const state = (n: Note) =>
    available.has(n.id)
      ? 'Flashcards available'
      : existing.has(n.id)
        ? 'Buried or suspended'
        : 'No flashcard yet'
  const pages = Math.ceil(connected.length / batchSize)
  const heading = useRef<HTMLHeadingElement>(null)
  const entry = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    if (shown) heading.current?.focus()
    else entry.current?.focus()
  }, [shown, page])
  if (!root || !connected.length) return <p>Connect at least one other note to start this exercise.</p>
  function compare() {
    // Only preselect complete title lines. Paraphrases and partial answers
    // require a learner’s judgment. The check never affects FSRS.
    const lines = new Set(answer.split('\n').map(normalize))
    const hits = all.filter((n) => lines.has(normalize(n.title))).slice(0, maxCheck)
    const correct = new Set(hits.map((n) => n.id))
    if (hub) {
      // A hub may have thousands of neighbors. Keep the exact names the
      // learner supplied and draw fresh comparison ideas for unfilled slots.
      const others = all.filter((n) => !correct.has(n.id))
      const check = hits.slice()
      while (check.length < maxCheck && others.length) {
        const i = Math.floor(Math.random() * others.length)
        check.push(others[i])
        others[i] = others.at(-1)!
        others.pop()
      }
      setSample(check)
    }
    mark(correct)
    reveal(true)
  }
  function toggle(key: string) {
    const next = new Set(checked)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    mark(next)
  }
  function next() {
    if (page + 1 >= pages) return show(null)
    setPage(page + 1)
  }
  function keys(event: React.KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.repeat || event.altKey) return
    if (!shown && (event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      compare()
      return
    }
    if (editable(event.target) || event.ctrlKey || event.metaKey) return
    if (shown && /^[1-6]$/.test(event.key)) {
      const item = branches[Number(event.key) - 1]
      if (item) {
        event.preventDefault()
        toggle(item.id)
      }
    } else if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault()
      shown ? next() : compare()
    }
  }
  return (
    <section className="recall-map stack" onKeyDown={keys}>
      <div className="eyebrow">
        <Network size={17} />
        Connections · Map recall{pages > 1 && ' · ' + (page + 1) + ' / ' + pages}
      </div>
      <h2 ref={heading} tabIndex={-1}>
        {shown ? 'Which ideas came back?' : 'Rebuild the map from memory'}
      </h2>
      <p>
        {shown
          ? 'Mark each idea you recalled, in your own words or by name. Exact title lines are preselected.'
          : 'What connects to “' +
            root.title +
            '”? Try to name ' +
            connected.length +
            ' related ' +
            (connected.length === 1 ? 'idea' : 'ideas') +
            ' and explain why.' +
            (hub
              ? ' This note has ' +
                all.length +
                ' neighbors. We’ll check up to 12 exact names you wrote, then fill any remaining spots with a sample.'
              : pages > 1
                ? ' Compare them in groups of six.'
                : '')}
      </p>
      <RecallDiagram root={root} branches={branches} checked={checked} toggle={toggle} shown={shown} />
      {shown ? (
        <>
          {answer.trim() && (
            <div className="recall-attempt">
              <strong>Your attempt</strong>
              <p>{answer.trim()}</p>
            </div>
          )}
          <div className="between wrap">
            <strong role="status">
              {checked.size} of {connected.length} recalled{hub ? ' in this sample' : ''}
            </strong>
            <span className="muted">Practice only · schedule unchanged</span>
          </div>
          {page + 1 === pages && subject && (
            <div className="recall-gaps">
              <div className="between wrap">
                <span>
                  {missed.length === 1
                    ? 'One idea to revisit.'
                    : 'Practice flashcards cover ' +
                      available.size +
                      ' of ' +
                      missed.length +
                      ' missed ideas.'}
                </span>
                <small>{state(subject)}</small>
              </div>
              <label>
                Focus on
                <select
                  aria-label="Missed idea"
                  value={subject.id}
                  onChange={(e) => focus(e.target.value)}
                >
                  {['No flashcard yet', 'Flashcards available', 'Buried or suspended'].map((group) => {
                    const choices = missed.filter((n) => state(n) === group)
                    return choices.length ? (
                      <optgroup key={group} label={group}>
                        {choices.map((n) => (
                          <option value={n.id} key={n.id}>
                            {n.title}
                          </option>
                        ))}
                      </optgroup>
                    ) : null
                  })}
                </select>
              </label>
              <div className="row wrap recall-follow">
                <button
                  className="inline-action"
                  onClick={() => show({ kind: 'mapCard', id, hide: subject.id })}
                >
                  <Image size={16} /> Create a diagram flashcard
                </button>
                <button
                  className="inline-action"
                  onClick={() => show({ kind: 'connection', left: id, right: subject.id })}
                >
                  <Waypoints size={16} /> Explain a missed link
                </button>
              </div>
            </div>
          )}
          {answer.trim() && (
            <div className="row wrap recall-follow">
              <button
                className="inline-action"
                onClick={() =>
                  edit({
                    title: 'Connections to ' + root.title,
                    body: answer.trim(),
                    tags: root.tags,
                    links: [root.id, ...checked],
                  })
                }
              >
                <NotebookPen size={16} />
                Create main note
              </button>
            </div>
          )}
          <div className="modal-actions wrap">
            {page > 0 && (
              <button className="btn" onClick={() => setPage(page - 1)}>
                Previous group
              </button>
            )}
            {page + 1 === pages && !!cards.length && (
              <button
                className="btn"
                onClick={() => review({ practice: true, ids: cards.map((c) => c.id) })}
              >
                <Layers size={16} />
                Practice {cards.length} {cards.length === 1 ? 'flashcard' : 'flashcards'}
              </button>
            )}
            <button className="btn primary" onClick={next}>
              {page + 1 < pages ? 'Next group' : 'Done'}
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      ) : (
        <>
          <textarea
            rows={3}
            aria-label="Recalled ideas"
            placeholder="One idea per line, or try it mentally…"
            value={answer}
            onChange={(e) => write(e.target.value)}
            ref={entry}
          />
          <div className="between wrap">
            <small className="muted">Temporary practice · no grades saved</small>
            <button className="btn primary" onClick={compare}>
              Reveal map<kbd aria-hidden="true">{modifierKey} ↵</kbd>
            </button>
          </div>
        </>
      )}
    </section>
  )
}
