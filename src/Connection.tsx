import { useMemo, useState } from 'react'
import { Waypoints, ArrowRight, ArrowLeftRight, FileText, Layers, Shuffle } from 'lucide-react'
import { color, useWorkspace } from './context'
import { normalize, graph } from './links'
import { shortestPath } from './layout'
import { Body } from './Notes'
import { hold, discard, finishDraft } from './drafts'
import { uid } from './utils'
import type { Note } from './types'

export function Connection({ left, right }: { left: string; right?: string }) {
  const { data, write, openNote, show, toast, store } = useWorkspace()
  const a = data.notes.find((n) => n.id === left)!
  const others = data.notes.filter((n) => n.id !== left)
  const [id, setId] = useState(right)
  const candidates = useMemo(() => {
    // Prefer a different topic with a two-step connection. This makes the
    // hidden common note useful feedback after the learner tries an explanation.
    const all = data.notes
    const routes = new Map(all.map((n) => [n.id, new Set<string>()]))
    for (const [s, t] of graph(all)) {
      routes.get(s)?.add(t)
      routes.get(t)?.add(s)
    }
    const direct = routes.get(left)!
    const second = new Set([...direct].flatMap((mid) => [...(routes.get(mid) ?? [])]))
    return others
      .map((n) => ({
        n,
        score:
          Number(second.has(n.id)) * 4 -
          Number(direct.has(n.id)) * 6 +
          Number(!n.tags.some((t) => a.tags.includes(t))) * 2,
      }))
      .sort((x, y) => y.score - x.score)
  }, [a, data.notes, left])
  const b = others.find((n) => n.id === id) ?? candidates[0]?.n
  const [answer, setAnswer] = useState('')
  const [shown, reveal] = useState(false)
  const [make, setMake] = useState(true)
  const [key] = useState(() => uid())
  const route = useMemo(() => (b ? shortestPath(data.notes, a.id, b.id) : []), [a, b, data.notes])
  const names = new Map(data.notes.map((n) => [n.id, n.title]))
  if (!a || !b) return <p>Make at least two notes to try this exercise.</p>
  const title = a.title + ' × ' + b.title
  const prompt = 'How does “' + a.title + '” relate to “' + b.title + '”?'
  const content = (text: string) => ({
    title,
    body: text,
    links: [a.id, b.id],
    tags: [...new Set([...a.tags, ...b.tags])],
  })
  function change(value: string) {
    setAnswer(value)
    if (value.trim()) hold({ key, kind: 'note', draft: content(value) })
    else discard(key)
  }
  function save() {
    if (!answer.trim()) return
    const t = Date.now()
    const note: Note = { ...content(answer.trim()), id: uid(), updated: t, created: t }
    let i = 1
    const taken = new Set(data.notes.map((n) => normalize(n.title)))
    while (taken.has(normalize(note.title))) note.title = title + ' (' + ++i + ')'
    write((d) => ({
      ...d,
      notes: [...d.notes, note],
      cards: make
        ? [
            ...d.cards,
            {
              id: uid(),
              front: prompt,
              back: answer.trim(),
              noteId: note.id,
              deck: 'Connections',
              created: t,
              updated: t,
              due: t,
            },
          ]
        : d.cards,
    }))
    finishDraft(store, key, () => toast(make ? 'Linked note and card saved' : 'Linked note saved'))
    openNote(note.id)
  }
  return (
    <div
      className="stack connection"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault()
          if (!shown) reveal(true)
          else save()
        }
      }}
    >
      <div className="eyebrow">
        <Waypoints size={17} />
        Atlas exercise
      </div>
      <h2>How do these ideas relate?</h2>
      <div className="pair">
        <span style={{ borderColor: color(a.tags[0]) }}>{a.title}</span>
        <ArrowLeftRight size={17} />
        <span style={{ borderColor: color(b.tags[0]) }}>{b.title}</span>
      </div>
      {!shown && (
        <>
          <p className="muted">
            Explain a shared mechanism, a difference or a cause. Use an example. You can reject a weak
            connection.
          </p>
          {!answer && others.length > 1 && (
            <div className="row">
              <label className="grow">
                <select aria-label="Compare with" value={b.id} onChange={(e) => setId(e.target.value)}>
                  {others.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="btn"
                onClick={() =>
                  setId(
                    candidates[(candidates.findIndex((c) => c.n.id === b.id) + 1) % candidates.length].n
                      .id,
                  )
                }
              >
                <Shuffle size={14} />
                Next pair
              </button>
            </div>
          )}
        </>
      )}
      {shown && (
        <div className="comparison stack">
          <small>{route.length ? 'Existing path' : 'These notes have no existing path.'}</small>
          {!!route.length && (
            <div className="row wrap">
              {route.map((key, i) => (
                <span key={key} className="row">
                  {i !== 0 && <ArrowRight size={14} />}
                  {names.get(key)}
                </span>
              ))}
            </div>
          )}
          {[a, b].map((n) => (
            <details key={n.id}>
              <summary>{n.title}</summary>
              <Body text={n.body || n.source?.quote || 'No details yet.'} preview />
            </details>
          ))}
          <p>
            Check your reasoning against both notes. A path records earlier links and does not prove
            causation.
          </p>
        </div>
      )}
      <textarea
        rows={4}
        value={answer}
        onChange={(e) => change(e.target.value)}
        aria-label="Your connection"
        placeholder="In my own words…"
      />
      {shown && (
        <label className="row">
          <input type="checkbox" checked={make} onChange={(e) => setMake(e.target.checked)} />
          <Layers size={16} />
          Add a question to the Connections deck
        </label>
      )}
      <div className="between wrap">
        <button
          className="inline-action"
          onClick={() => {
            discard(key)
            show(null)
          }}
        >
          Discard
        </button>
        <button
          className="btn primary"
          disabled={shown && !answer.trim()}
          onClick={() => (shown ? save() : reveal(true))}
        >
          {shown ? (
            <>
              <FileText size={16} />
              Save linked note
            </>
          ) : (
            <>
              Compare notes
              <ArrowRight size={15} />
            </>
          )}
        </button>
      </div>
    </div>
  )
}
