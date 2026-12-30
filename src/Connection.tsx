import { useMemo, useState } from 'react'
import { Link2, Waypoints, ArrowRight, ArrowLeftRight, FileText, Layers, Shuffle } from 'lucide-react'
import { color, useWorkspace } from './context'
import { normalize, indexIdeas } from './links'
import { Placement } from './zettel/Placement'
import { validPredecessor } from './zettel/branches'
import { sourcesOf } from './zettel/references'
import { NoteSelect } from './NoteSelect'
import { useVisibility } from './assistant/visibility'
import { Paged } from './Paged'
import { shortestPath } from './layout'
import { Body } from './Notes'
import { hold, discard, finishDraft } from './drafts'
import { uid } from './utils'
import type { Note } from './types'

export function Connection({ left, right }: { left: string; right?: string }) {
  const { data, write, openNote, show, toast, store } = useWorkspace()
  const { byId, adjacent, labels } = indexIdeas(data.notes)
  const a = byId.get(left)
  const allowed = useVisibility()
  const others = useMemo(() => [...byId.values()].filter((n) => n.id !== left), [byId, left])
  const [id, setId] = useState(right)
  const candidates = useMemo(() => {
    // Prefer a different topic with a two-step connection. This makes the
    // hidden common note useful feedback after the learner tries an explanation.
    if (!a) return []
    const direct = adjacent.get(left)!
    const second = new Set<string>()
    for (const mid of direct) {
      if (allowed.note(byId.get(mid)!)) for (const id of adjacent.get(mid) ?? []) second.add(id)
    }
    return others
      .filter(allowed.note)
      .map((n) => ({
        n,
        score:
          Number(second.has(n.id)) * 4 -
          Number(direct.has(n.id)) * 6 +
          Number(!n.tags.some((t) => a.tags.includes(t))) * 2,
      }))
      .sort((x, y) => y.score - x.score)
  }, [a, adjacent, byId, left, others, allowed])
  const b = (id ? byId.get(id) : undefined) ?? candidates[0]?.n
  const [answer, setAnswer] = useState('')
  const [shown, reveal] = useState(false)
  const [make, setMake] = useState(true)
  const [predecessor, setPredecessor] = useState<string>()
  const [key] = useState(() => uid())
  const route = useMemo(() => {
    if (!a || !b || !shown) return []
    const pool = allowed.concealed
      ? data.notes.filter((n) => n === a || n === b || allowed.note(n))
      : data.notes
    return shortestPath(pool, a.id, b.id)
  }, [a, b, data.notes, shown, allowed])

  const descriptions = useMemo(
    () =>
      route.flatMap((to, i) => {
        if (!i) return []
        const from = route[i - 1]
        return [
          [from, to],
          [to, from],
        ].flatMap(([first, second]) => {
          const info = labels.get(first + '/' + second)
          return info
            ? [
                {
                  key: first + '/' + second,
                  first: byId.get(first)!.title,
                  second: byId.get(second)!.title,
                  info,
                },
              ]
            : []
        })
      }),
    [route, labels, byId],
  )

  if (a && !b && others.length)
    return (
      <div className="stack connection">
        <h2>Choose a main note to compare</h2>
        <p>Hidden study material stays out of automatic pairs until you reveal it.</p>
        <NoteSelect
          items={others}
          optional
          emptyLabel="Choose a main note"
          label="Compare with"
          choose={setId}
        />
      </div>
    )
  if (!a || !b) return <p>Make at least two main notes to try this exercise.</p>
  const title = a.title + ' × ' + b.title
  const prompt = 'How does “' + a.title + '” relate to “' + b.title + '”?'
  const content = (text: string) => ({
    title,
    body: text,
    predecessor,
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
    if (!validPredecessor(data.notes, undefined, predecessor)) return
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
    finishDraft(store, key, () =>
      toast(make ? 'Linked main note and flashcard saved' : 'Linked main note saved'),
    )
    openNote(note.id)
  }
  return (
    <div
      className="stack connection"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.repeat && !e.nativeEvent.isComposing) {
          e.preventDefault()
          if (!shown) reveal(true)
          else save()
        }
      }}
    >
      <div className="eyebrow">
        <Waypoints size={17} />
        Connections exercise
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
              <NoteSelect label="Compare with" items={others} value={b} choose={setId} />
              <button
                className="btn"
                disabled={!candidates.some(({ n }) => n.id !== b.id)}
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
              <Paged items={route} label="connection path" size={18}>
                {(key) => (
                  <span key={key} className="row">
                    {key !== route[0] && <Link2 aria-hidden="true" size={14} />}
                    {byId.get(key)?.title}
                  </span>
                )}
              </Paged>
            </div>
          )}
          {descriptions.length > 0 && (
            <div role="group" aria-label="Saved relationships" className="connection-descriptions stack">
              <Paged items={descriptions} label="saved relationships" size={4}>
                {({ key, first, second, info }) => (
                  <div key={key}>
                    <span>
                      {first} <strong>{info.label}</strong> {second}
                    </span>
                    {info.reason && <p>{info.reason}</p>}
                  </div>
                )}
              </Paged>
            </div>
          )}
          {[a, b].map((n) => (
            <details key={n.id}>
              <summary>{n.title}</summary>
              <Body
                text={n.body || n.source?.quote || 'No details yet.'}
                preview
                sources={sourcesOf(n)}
              />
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
        <>
          <Placement
            predecessor={predecessor}
            onChange={(id) => {
              setPredecessor(id)
              if (answer.trim())
                hold({ key, kind: 'note', draft: { ...content(answer), predecessor: id } })
            }}
          />
          <label className="row">
            <input type="checkbox" checked={make} onChange={(e) => setMake(e.target.checked)} />
            <Layers size={16} />
            Add a flashcard to the Connections deck
          </label>
        </>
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
              Save linked main note
            </>
          ) : (
            <>
              Compare main notes
              <ArrowRight size={15} />
            </>
          )}
        </button>
      </div>
    </div>
  )
}
