import { useContext, useMemo, useState, type KeyboardEvent } from 'react'
import {
  ArrowRight,
  Check,
  CirclePlus,
  Map as MapIcon,
  NotebookPen,
  Plus,
  Route,
  Search,
  Trash2,
  Waypoints,
} from 'lucide-react'
import { useWorkspace, byDate } from '../context'
import { MapIdeas } from './MapIdeas'
import { EditControls } from '../EditGuard'
import { Paged } from '../Paged'
import { indexIdeas, indexNotes, normalize } from '../links'
import { rankedMatches } from '../search'
import { getBoard, putBoard } from '../studio/boards'
import { modifierKey } from '../utils'
import { roleNames, roleOf, isCapture, develop } from '../zettel/roles'
import { sourcesOf } from '../zettel/references'
import type { Board, Note, Structure } from '../types'
import { appendSteps, mapLimit, newMap } from './model'
import { enterMap, lastStep, mapped, mapLabel, type MapAction, type MapBoard } from './workspace'
import { arrange } from './layout'
import './mapDialogs.css'

const hotSave = (e: KeyboardEvent<HTMLFormElement>) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
    e.preventDefault()
    if (!e.repeat) e.currentTarget.requestSubmit()
  }
}
function Actions({ label, disabled }: { label: string; disabled: boolean }) {
  const { cancel } = useContext(EditControls)
  return (
    <div className="modal-actions">
      <button type="button" className="btn" onClick={cancel}>
        Cancel
      </button>
      <button type="submit" className="btn primary" disabled={disabled}>
        {label}
        <ArrowRight size={15} />
      </button>
    </div>
  )
}

function Details({
  action,
  board,
}: {
  action: Extract<MapAction, { kind: 'mapDetails' }>
  board?: Board
}) {
  const w = useWorkspace()
  const { ask } = useContext(EditControls)
  const starting = action.noteIds ?? []
  const [skip, setSkip] = useState<string[]>([])
  const ids = starting.filter((id) => !skip.includes(id))
  const title = board?.title ?? action.title ?? ''
  const kind = board?.structure?.kind ?? action.layout ?? 'hub'
  const initial = board?.structure?.premise ?? ''
  const [name, setName] = useState(title)
  const [layout, setLayout] = useState(kind)
  const [premise, setPremise] = useState(initial)
  const dirty = name !== title || layout !== kind || premise !== initial || skip.length > 0
  const editing = !!board?.structure
  const full = ids.length > mapLimit
  function save() {
    if (!name.trim() || full) return
    const next = board
      ? {
          ...board,
          title: name.trim(),
          structure: {
            kind: layout,
            showInConnections:
              layout === 'train' && board.structure?.kind === 'train'
                ? board.structure.showInConnections
                : undefined,
            premise: premise.trim() || undefined,
            steps: board.structure?.steps ?? [],
          },
        }
      : newMap(name, layout, ids, premise)
    w.write((d) => putBoard(d, next))
    enterMap(w, next.id, ids[0])
  }
  return (
    <form
      className="map-form stack"
      data-unsaved={dirty}
      onKeyDown={hotSave}
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <h2>{editing ? 'Edit map' : board ? 'Map this board' : 'New map'}</h2>
      <div className="map-choices" role="group" aria-label="Map type">
        {(['hub', 'train'] as const).map((type) => {
          const Glyph = type === 'hub' ? Waypoints : Route
          return (
            <button
              type="button"
              aria-pressed={layout === type}
              onClick={() => setLayout(type)}
              key={type}
            >
              <Glyph size={19} />
              <b>{mapLabel(type)}</b>
              <span>
                {type === 'hub'
                  ? 'Group related ideas around a topic.'
                  : 'Develop an argument in order, with side branches.'}
              </span>
            </button>
          )
        })}
      </div>
      <label>
        Map title
        <input
          data-initial-focus
          aria-label="Map title"
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          placeholder={layout === 'hub' ? 'Memory and learning' : 'What makes an idea stick?'}
          required
          maxLength={500}
        />
      </label>
      <label>
        Guiding question or premise <span className="muted">· optional</span>
        <textarea
          aria-label="Map premise"
          value={premise}
          placeholder="What will this map help you understand?"
          maxLength={4000}
          rows={3}
          onChange={(e) => setPremise(e.currentTarget.value)}
        />
      </label>
      {starting.length > 0 && (
        <div className="map-starting stack">
          <strong>Choose main notes · {ids.length}</strong>
          <Paged label="starting main notes" items={starting} size={6}>
            {(id) => (
              <label key={id} className="row">
                <input
                  type="checkbox"
                  checked={!skip.includes(id)}
                  onChange={(e) =>
                    setSkip(e.target.checked ? skip.filter((k) => k !== id) : [...skip, id])
                  }
                />
                <span>{indexIdeas(w.data.notes).byId.get(id)?.title}</span>
              </label>
            )}
          </Paged>
        </div>
      )}
      <p className="muted">
        {full
          ? 'Choose up to ' + mapLimit + ' main notes.'
          : ids.length
            ? 'Start with ' + ids.length + (ids.length === 1 ? ' main note.' : ' main notes.')
            : board
              ? 'Your Studio draft and evidence stay with this map.'
              : 'Add main notes next. You can switch map type at any time.'}
      </p>
      {editing && (
        <button
          className="inline-action danger-text"
          type="button"
          onClick={() =>
            ask({
              kind: 'confirm',
              title: 'Remove the map from this board?',
              description:
                'The map order, branches, and reasons will be removed. Your Studio board, writing, evidence, main notes and flashcards will stay in your library.',
              label: 'Remove map',
              action: () => {
                w.write((d) => putBoard(d, { ...board, structure: undefined }))
                w.go('maps')
              },
            })
          }
        >
          <Trash2 size={15} />
          Remove map
        </button>
      )}
      <Actions
        label={editing ? 'Save map' : layout === 'train' ? 'Create structure note' : 'Create Topic hub'}
        disabled={!name.trim() || full}
      />
    </form>
  )
}

function Reason({ board, noteId }: { board: MapBoard; noteId: string }) {
  const { data, write, show } = useWorkspace()
  const step = board.structure.steps.find((s) => s.noteId === noteId)
  const [value, setValue] = useState(step?.reason ?? '')
  if (!step) return <p>This step is no longer in the map.</p>
  const { steps, kind } = board.structure
  const position = steps.indexOf(step)
  const depth = step.level ?? 0
  const lead = steps.slice(0, position).findLastIndex((s) => (s.level ?? 0) === Math.max(0, depth - 1))
  const context =
    lead >= 0 && (depth || kind === 'train')
      ? (depth ? 'Branch of ' : 'After ') +
        arrange(board.structure).vertices[lead].address +
        ' · ' +
        (indexNotes(data.notes).byId.get(steps[lead].noteId)?.title ?? 'Missing note')
      : undefined
  return (
    <form
      className="map-form stack"
      data-unsaved={value !== (step.reason ?? '')}
      onKeyDown={hotSave}
      onSubmit={(e) => {
        e.preventDefault()
        const steps = board.structure.steps.map((s) =>
          s === step ? { ...s, reason: value.trim() || undefined } : s,
        )
        write((d) => putBoard(d, { ...board, structure: { ...board.structure, steps } }))
        show(null)
      }}
    >
      <h2>Why here?</h2>
      <p>
        {indexNotes(data.notes).byId.get(noteId)?.title ?? 'Removed note'} · {board.title}
      </p>
      {context && <p className="muted">{context}</p>}
      <textarea
        aria-label="Reason for this place"
        rows={5}
        maxLength={2000}
        placeholder={
          board.structure.kind === 'train'
            ? 'How does this change the argument?'
            : 'What makes this a useful entry point?'
        }
        value={value}
        onChange={(e) => setValue(e.currentTarget.value)}
      />
      <p className="muted">
        Only this map uses the explanation. The note stays as you wrote it. Save with {modifierKey} +
        Enter.
      </p>
      <Actions label="Save reason" disabled={value.trim() === (step.reason ?? '')} />
    </form>
  )
}

function Place({ noteIds, layout }: { noteIds: string[]; layout?: Structure['kind'] }) {
  const w = useWorkspace()
  const [query, setQuery] = useState('')
  const boards = (w.data.boards ?? [])
    .filter((b) => normalize(b.title).includes(normalize(query)))
    .sort((a, b) => Number(!!b.structure) - Number(!!a.structure) || byDate(a, b))
  const title =
    noteIds.length === 1
      ? indexNotes(w.data.notes).byId.get(noteIds[0])?.title
      : noteIds.length + ' main notes'
  return (
    <div className="map-form stack">
      <h2>Add to map</h2>
      <p>{title}</p>
      <button
        className="btn primary"
        disabled={noteIds.length > mapLimit}
        onClick={() => w.show({ kind: 'mapDetails', noteIds, layout, title: query.trim() })}
      >
        <Plus size={17} />
        New map
      </button>
      {(w.data.boards?.length ?? 0) > 4 && (
        <label className="field-search row">
          <Search size={16} />
          <input
            aria-label="Find a map or board"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            placeholder="Find a map or board"
          />
        </label>
      )}
      <div className="map-results">
        {boards.map((b) => {
          if (b.hidden)
            return (
              <button type="button" key={b.id} onClick={() => w.go('studio', b.id)}>
                <MapIcon size={17} />
                <span>
                  <b>{b.title}</b>
                  <small>Sources hidden</small>
                </span>
                <span className="row">
                  Resume in Studio
                  <ArrowRight size={15} />
                </span>
              </button>
            )
          const ids = new Set(b.structure?.steps.map((s) => s.noteId))
          const add = noteIds.filter((id) => !ids.has(id))
          const full = add.length + ids.size > mapLimit
          return (
            <button
              type="button"
              key={b.id}
              disabled={full}
              onClick={() => {
                if (add.length) w.write((d) => putBoard(d, appendSteps(b, add)))
                enterMap(w, b.id, add[0] ?? noteIds[0])
              }}
            >
              <MapIcon size={17} />
              <span>
                <b>{b.title}</b>
                <small>
                  {full
                    ? 'Too many main notes'
                    : b.structure
                      ? mapLabel(b.structure.kind) + ' · ' + ids.size + ' main notes'
                      : 'Studio board · create a Topic hub'}
                </small>
              </span>
              {!add.length ? (
                <span className="row">
                  Open
                  <ArrowRight size={15} />
                </span>
              ) : (
                <CirclePlus size={18} />
              )}
            </button>
          )
        })}
      </div>
      <p className="muted">
        A main note can be on several maps. Adding it here won’t classify it as evidence.
      </p>
    </div>
  )
}

function Members({ board }: { board: MapBoard }) {
  const w = useWorkspace()
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [limit, setLimit] = useState(40)
  const members = useMemo(
    () => new Set(board.structure.steps.map((s) => s.noteId)),
    [board.structure.steps],
  )
  const remaining = mapLimit - members.size
  const from = lastStep(w.store, board)
  const links = from ? indexIdeas(w.data.notes).adjacent.get(from) : undefined
  const ordered = useMemo(
    () =>
      w.data.notes
        .filter((n) => !isCapture(n) && !members.has(n.id))
        .sort((a, b) => Number(!!links?.has(b.id)) - Number(!!links?.has(a.id)) || byDate(a, b)),
    [w.data.notes, members, links],
  )
  const matches = useMemo(() => {
    const results = rankedMatches<Note>(query, limit + 1)
    for (const n of ordered) {
      results.add(
        n.title,
        () =>
          [n.address, n.tags.join(' '), n.body, n.question, ...sourcesOf(n).map((s) => s.quote)].join(
            ' ',
          ),
        () => n,
      )
      if (results.full()) break
    }
    return results.results()
  }, [ordered, query, limit])
  const selected = new Set(chosen)
  function toggle(id: string) {
    if (selected.has(id)) setChosen(chosen.filter((i) => i !== id))
    else if (chosen.length < remaining) setChosen([...chosen, id])
  }
  function save(ids: string[]) {
    if (!ids.length || ids.length > remaining) return
    w.write((d) => putBoard(d, appendSteps(board, ids)))
    enterMap(w, board.id, ids[0])
  }
  return (
    <form
      className="map-form stack"
      data-unsaved={chosen.length > 0}
      onKeyDown={hotSave}
      onSubmit={(e) => {
        e.preventDefault()
        save(chosen)
      }}
    >
      <h2>Add main notes</h2>
      <p>
        Choose main notes in the order you want them to appear in <b>{board.title}</b>.
      </p>
      <label className="field-search row">
        <Search size={17} />
        <input
          aria-label="Find main notes to add"
          placeholder="Search titles, IDs, tags and text"
          value={query}
          onChange={(e) => {
            setQuery(e.currentTarget.value)
            setLimit(40)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.metaKey || e.ctrlKey) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              e.currentTarget.form?.querySelector<HTMLButtonElement>('.map-results button')?.focus()
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              if (e.repeat) return
              if (matches[0]) toggle(matches[0].id)
            }
          }}
        />
      </label>
      <div className="between wrap">
        <small className="muted">
          {chosen.length}/{remaining} · {modifierKey} ↵ to add
        </small>
        <button type="button" className="inline-action" onClick={() => w.go('studio', board.id)}>
          Sources and ideas in Studio <ArrowRight size={14} />
        </button>
      </div>
      <div className="map-results">
        {matches.slice(0, limit).map((n) => (
          <button
            type="button"
            aria-pressed={selected.has(n.id)}
            key={n.id}
            disabled={chosen.length >= remaining && !selected.has(n.id)}
            onClick={() => toggle(n.id)}
          >
            {selected.has(n.id) ? <i>{chosen.indexOf(n.id) + 1}</i> : <NotebookPen size={16} />}
            <span>
              <b>{n.title}</b>
              <small>
                {[
                  roleNames[roleOf(n)],
                  ...(links?.has(n.id) ? ['Linked to selected step'] : []),
                  ...n.tags,
                ].join(' · ')}
              </small>
            </span>
            {selected.has(n.id) ? <Check size={17} /> : <Plus size={16} />}
          </button>
        ))}
        {matches.length > limit && (
          <button type="button" onClick={() => setLimit(limit + 40)}>
            Show more main notes
          </button>
        )}
        {!matches.length && (
          <p className="muted">
            {ordered.length ? 'No matching main notes.' : 'No more main notes to add.'} Keep reference
            entries and fleeting notes in Studio or create a main note from one first.
          </p>
        )}
      </div>
      {!chosen.length && (
        <button
          className="inline-action"
          type="button"
          onClick={() => w.show({ kind: 'note', draft: { title: query.trim() }, mapId: board.id })}
        >
          <Plus size={16} />
          Write a new main note
        </button>
      )}
      <Actions
        label={
          chosen.length
            ? 'Add ' + chosen.length + (chosen.length === 1 ? ' main note' : ' main notes')
            : 'Add to map'
        }
        disabled={!chosen.length}
      />
    </form>
  )
}

export default function MapDialogs({ action }: { action: MapAction }) {
  const { data, show } = useWorkspace()
  if ('noteIds' in action && action.noteIds?.some((id) => !indexIdeas(data.notes).byId.has(id))) {
    const capture = action.noteIds
      .map((id) => indexNotes(data.notes).byId.get(id))
      .find((n) => n && isCapture(n))
    return (
      <section className="map-form stack">
        <h2>Choose main notes for Maps</h2>
        <p>
          Keep reference entries and fleeting notes in Sources and ideas in Studio, or create a main note
          from one first.
        </p>
        {capture && (
          <button className="btn primary" onClick={() => show(develop(capture))}>
            Create main note
          </button>
        )}
      </section>
    )
  }
  if (action.kind === 'placeOnMap') return <Place noteIds={action.noteIds} layout={action.layout} />
  const board = action.boardId ? getBoard(data, action.boardId) : undefined
  if (board?.hidden) return <p>Show sources in Studio to work with this map.</p>
  if (action.boardId && !board) return <p>This board is unavailable.</p>
  if (action.kind === 'mapDetails') return <Details action={action} board={board} />
  if (!mapped(board)) return <p>This map is unavailable.</p>
  if (action.kind === 'mapIdeas') {
    const note = indexIdeas(data.notes).byId.get(action.noteId)
    if (!note || !board.structure.steps.some((s) => s.noteId === note.id))
      return <p>This step is no longer available.</p>
    return <MapIdeas board={board} note={note} onLinked={action.onLinked} />
  }
  return action.kind === 'mapMembers' ? (
    <Members board={board} />
  ) : (
    <Reason board={board} noteId={action.noteId} />
  )
}
