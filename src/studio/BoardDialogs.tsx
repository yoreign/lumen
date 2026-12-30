import { Placement } from '../zettel/Placement'
import { validPredecessor, isMain } from '../zettel/branches'
import { entrySource, entryForSource } from '../zettel/references'
import { develop, roleNames, roleOf } from '../zettel/roles'
import { useState, useMemo, useContext } from 'react'
import { EditControls as Controls } from '../EditGuard'
import {
  ArrowRight,
  BookOpen,
  EyeOff,
  FileText,
  Highlighter,
  Layers,
  LibraryBig,
  Lightbulb,
  Map as MapIcon,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { byDate, relative, useWorkspace } from '../context'
import type { Board, EvidenceLane, Evidence } from '../types'
import { rankedMatches } from '../search'
import { indexNotes, normalize } from '../links'
import { isMember } from '../maps/model'
import { mapLabel } from '../maps/workspace'
import { fromHighlight } from '../passages'
import { afterSave } from '../drafts'
import { uid, modifierKey } from '../utils'
import {
  addPin,
  cleanTitle,
  getBoard,
  hasPin,
  hasSynthesisCard,
  labels,
  lanes,
  newBoard,
  passagesWithoutNotes,
  pinLabel,
  pinText,
  publicationState,
  publish,
  putBoard,
  suggestTitle,
  synthesisQuestion,
  unavailableNotes,
  type Pin,
  type StudioAction,
} from './model'
import './boardDialogs.css'

function LanePicker({ lane, select }: { lane: EvidenceLane; select: (value: EvidenceLane) => void }) {
  return (
    <div className="board-lane-picker" role="group" aria-label="Place in column">
      {lanes.map((key) => (
        <button
          type="button"
          key={key}
          data-lane={key}
          aria-pressed={lane === key}
          onClick={() => select(key)}
        >
          <i className="dot" />
          {labels[key]}
        </button>
      ))}
    </div>
  )
}
function Submit({ label, disabled = false }: { label: string; disabled?: boolean }) {
  const { cancel } = useContext(Controls)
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

function ChooseBoard() {
  const { data, go, show } = useWorkspace()
  const [term, setTerm] = useState('')
  const boards = (data.boards ?? []).slice().sort(byDate)
  const available = boards.filter((b) => normalize(b.title).includes(normalize(term)))
  return (
    <section className="board-panel stack">
      <h2>My boards</h2>
      <p>Organize notes and passages around a question. Save the connections you find as a new note.</p>
      {boards.length > 7 && (
        <label className="field-search row">
          <Search size={16} />
          <input
            aria-label="Find board"
            placeholder="Find a board…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && e.key === 'Enter' && available[0])
                go('studio', available[0].id)
            }}
          />
        </label>
      )}
      <div className="board-results">
        {available.map((b) => (
          <button type="button" key={b.id} onClick={() => go('studio', b.id)}>
            {b.hidden ? (
              <EyeOff size={18} />
            ) : b.structure ? (
              <MapIcon size={18} />
            ) : (
              <LibraryBig size={18} />
            )}
            <span className="grow truncate">
              {b.title}
              {b.hidden ? (
                <small>Sources hidden</small>
              ) : (
                <small>
                  {b.structure &&
                    mapLabel(b.structure.kind) +
                      ' · ' +
                      b.structure.steps.length +
                      (b.structure.steps.length === 1 ? ' note · ' : ' notes · ')}
                  {b.items.length} {b.items.length === 1 ? 'item' : 'items'} · {relative(b.updated)}
                </small>
              )}
            </span>
            <ArrowRight size={15} />
          </button>
        ))}
        {term && !available.length && <p>No matching boards.</p>}
      </div>
      <button className="btn primary" onClick={() => show({ kind: 'newBoard' })}>
        <Plus size={16} />
        New board
      </button>
      <button className="inline-action" onClick={() => go('maps')}>
        <MapIcon size={15} /> Explore Maps
      </button>
    </section>
  )
}
function NameBoard({ board }: { board?: Board }) {
  const { write, go, show } = useWorkspace()
  const { ask } = useContext(Controls)
  const [title, set] = useState(board?.title || '')
  const deleteLabel = board?.structure ? 'Delete board and map' : 'Delete board'
  const remove = () =>
    board &&
    ask({
      kind: 'confirm',
      title: board.structure ? 'Delete this board and its map?' : 'Delete this board?',
      description:
        '“' +
        board.title +
        '”, ' +
        (board.structure ? 'its map, branches, reasons, ' : 'its arrangement, ') +
        'comments and draft will be deleted. Saved notes, highlights and flashcards stay in the library.',
      label: deleteLabel,
      action: () => {
        write((d) => ({ ...d, boards: d.boards?.filter((b) => b.id !== board.id) }))
        go('studio')
      },
    })
  return (
    <form
      className="board-panel stack"
      data-unsaved={title !== (board?.title || '')}
      onSubmit={(e) => {
        e.preventDefault()
        if (!title.trim()) return
        const next = board ? { ...board, title: title.trim() } : newBoard(title)
        write((d) => putBoard(d, next))
        go('studio', next.id)
      }}
    >
      <h2>{board ? 'Edit board' : 'New board'}</h2>
      <p>
        {board?.structure
          ? 'This title also appears in Maps.'
          : 'Start with a question that invites more than one explanation.'}
      </p>
      <label className="board-field">
        {board?.structure ? 'Board and map title' : 'Research question'}
        <input
          autoFocus
          data-initial-focus
          value={title}
          maxLength={board?.structure ? 500 : 180}
          onChange={(e) => set(e.target.value)}
          placeholder="Why do two lakes warm at different rates?"
        />
      </label>
      <Submit label={board ? 'Save changes' : 'Create board'} disabled={!title.trim()} />
      {board?.structure && !board.hidden && title === board.title && (
        <button
          type="button"
          className="inline-action"
          onClick={() => show({ kind: 'mapDetails', boardId: board.id })}
        >
          <MapIcon size={15} /> Edit map details
        </button>
      )}
      {board && (
        <button type="button" className="inline-action danger-text board-delete" onClick={remove}>
          <Trash2 size={15} />
          {deleteLabel}
        </button>
      )}
    </form>
  )
}
function PinToBoard({ material: original }: { material: Pin }) {
  const { data, show, write, go, toast, store, page, id: visible } = useWorkspace()
  const target = original.noteId
    ? indexNotes(data.notes).byId.get(original.noteId)
    : entryForSource(data, original.source)
  const source = target && entrySource(target)
  const material: Pin = source ? { source } : original
  const { ask } = useContext(Controls)
  const boards = (data.boards ?? []).slice().sort(byDate)
  const [id, setId] = useState(() =>
    ['studio', 'bridge', 'maps'].includes(page) && boards.some((b) => b.id === visible)
      ? visible
      : boards[0]?.id || '',
  )
  const existing = boards.find((b) => b.id === id)
  const [title, set] = useState('')
  const [lane, place] = useState<EvidenceLane>('support')
  const [memo, comment] = useState('')
  // A hidden board must behave identically for members and non-members.
  const hidden = existing?.hidden
  const duplicate = !!existing && !hidden && hasPin(existing, material)
  const openOnly = hidden || duplicate
  const dirty = !!(memo || (title && (!existing || openOnly)))
  const [visit, open] = useState(page === 'tour')
  return (
    <form
      className="board-panel stack"
      data-unsaved={dirty}
      onSubmit={(e) => {
        e.preventDefault()
        if (openOnly) {
          const resume = () => go('studio', id)
          if (!dirty) return resume()
          return ask({
            kind: 'confirm',
            title: 'Discard this unfinished pin?',
            description:
              'Opening the board will discard the title or comment you typed here. Nothing will be added.',
            label: 'Discard and open',
            action: resume,
          })
        }
        if (!existing && !title.trim()) return
        const b = existing ?? newBoard(title)
        write((d) => putBoard(d, addPin(b, material, lane, memo)))
        afterSave(store, () => toast('Added to Studio'))
        if (visit) go('studio', b.id)
        else show(null)
      }}
    >
      <h2>Add to Studio</h2>
      <div className="board-clip" role="region" aria-label="Selected material" tabIndex={0}>
        <strong>{pinLabel(data, material)}</strong>
        <p>{pinText(data, material).slice(0, 360)}</p>
      </div>
      {boards.length > 0 && (
        <label className="board-field">
          Board
          <select data-initial-focus value={id} onChange={(e) => setId(e.target.value)}>
            {boards.map((b) => (
              <option value={b.id} key={b.id}>
                {b.title}
                {b.hidden ? ' · Sources hidden' : b.structure && ' · ' + mapLabel(b.structure.kind)}
              </option>
            ))}
            <option value="">Create a new board…</option>
          </select>
        </label>
      )}
      {!existing && (
        <label className="board-field">
          Research question
          <input
            required
            autoFocus
            maxLength={180}
            placeholder="What am I trying to find out?"
            value={title}
            onChange={(e) => set(e.target.value)}
          />
        </label>
      )}
      {hidden ? (
        <p role="status">Show sources in Studio before adding evidence, or choose a different board.</p>
      ) : duplicate ? (
        <p role="status">This item is already on the board.</p>
      ) : (
        <>
          {existing?.structure && (
            <small className="board-info">
              Adding evidence keeps the map’s notes and order unchanged.
            </small>
          )}
          <LanePicker lane={lane} select={place} />
          <label className="board-field">
            Why it matters (optional)
            <textarea rows={2} value={memo} onChange={(e) => comment(e.target.value)} />
          </label>
          <label className="row">
            <input type="checkbox" checked={visit} onChange={(e) => open(e.target.checked)} />
            Open the board after adding
          </label>
        </>
      )}
      <Submit
        label={hidden ? 'Resume in Studio' : duplicate ? 'Open board' : 'Add to board'}
        disabled={!existing && !title.trim()}
      />
    </form>
  )
}

function Collect({ board, initial }: { board: Board; initial: EvidenceLane }) {
  const { data, write, show, toast, store } = useWorkspace()
  const [lane, place] = useState(initial)
  const [mode, switchMode] = useState<'notes' | 'fleeting' | 'highlights' | 'idea'>(() =>
    data.notes.some(isMain)
      ? 'notes'
      : data.notes.some((n) => n.role === 'fleeting')
        ? 'fleeting'
        : data.notes.length || data.highlights.length
          ? 'highlights'
          : 'idea',
  )
  const [q, set] = useState('')
  const [cursor, move] = useState(0)
  const [idea, compose] = useState('')
  const [memo, comment] = useState('')
  const { matches, total } = useMemo(() => {
    const rank = rankedMatches<Pin>(q, 48)
    let total = 0
    if (mode === 'notes' || mode === 'fleeting') {
      const used = new Set(board.items.map((i) => i.noteId))
      for (const n of data.notes.slice().sort(byDate)) {
        if (used.has(n.id) || (mode === 'notes' ? !isMain(n) : n.role !== 'fleeting')) continue
        total++
        rank.add(
          n.title,
          () => [n.address, n.body, n.tags.join(' ')].join(' '),
          () => ({ noteId: n.id }),
        )
      }
    } else if (mode === 'highlights') {
      const used = new Set(board.items.map((i) => i.noteId ?? i.source?.entryId))
      for (const note of data.notes.slice().sort(byDate)) {
        if (note.role !== 'reference' || used.has(note.id)) continue
        const source = entrySource(note)
        const pin: Pin = source ? { source } : { noteId: note.id }
        if (hasPin(board, pin)) continue
        total++
        rank.add(
          note.title,
          () => pinLabel(data, pin) + ' ' + pinText(data, pin),
          () => pin,
        )
      }
      // A legacy highlight without a reference entry remains usable once.
      for (const mark of data.highlights) {
        const pin = { source: fromHighlight(mark) }
        if (entryForSource(data, pin.source)) continue
        if (hasPin(board, pin)) continue
        total++
        rank.add(
          mark.quote,
          () => pinLabel(data, pin),
          () => pin,
        )
      }
    }
    return { matches: rank.results(), total }
  }, [board, mode, q, data.notes, data.highlights, data.books])
  function save(pin?: Pin) {
    if (!pin && (mode !== 'idea' || !idea.trim())) return
    const item: Evidence = { id: uid(), title: idea.trim(), memo: memo.trim(), lane }
    const next = pin ? addPin(board, pin, lane) : { ...board, items: [...board.items, item] }
    write((d) => putBoard(d, next))
    afterSave(store, () => toast('Added to ' + labels[lane].toLowerCase()))
    if (pin && (idea || memo)) switchMode('idea')
    else show(null)
  }
  return (
    <div className="board-panel stack" data-unsaved={!!(idea || memo)}>
      <h2>Add material</h2>
      <LanePicker lane={lane} select={place} />
      <div className="board-types" role="group" aria-label="Material type">
        {(['notes', 'fleeting', 'highlights', 'idea'] as const).map((m, i) => {
          const Icon = [FileText, FileText, Highlighter, Lightbulb][i]
          return (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => {
                switchMode(m)
                set('')
                move(0)
              }}
            >
              <Icon size={15} />
              {['Main notes', 'Fleeting notes', 'Reference entries', 'Own idea'][i]}
            </button>
          )
        })}
      </div>
      {mode !== 'idea' ? (
        <>
          <label className="field-search row">
            <Search size={16} />
            <input
              autoFocus
              data-initial-focus
              aria-label="Find material"
              placeholder={
                mode === 'highlights' ? 'Find a passage, comment or book…' : 'Find a note, ID or tag…'
              }
              value={q}
              onChange={(e) => {
                set(e.target.value)
                move(0)
              }}
              onKeyDown={(e) => {
                if (!matches.length || e.nativeEvent.isComposing) return
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault()
                  move((cursor + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
                  requestAnimationFrame(() =>
                    document
                      .querySelector('.board-results [aria-current]')
                      ?.scrollIntoView({ block: 'nearest' }),
                  )
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  save(matches[cursor])
                }
              }}
            />
          </label>
          <div className="board-results">
            {matches.map((m, i) => (
              <button
                key={m.noteId || m.source?.entryId || m.source?.highlightId}
                type="button"
                aria-current={i === cursor ? 'true' : undefined}
                onClick={() => save(m)}
              >
                {m.noteId ? <FileText size={16} /> : <Highlighter size={16} />}
                <span className="grow truncate">
                  {pinLabel(data, m)}
                  <small>{pinText(data, m).slice(0, 220)}</small>
                </span>
                <Plus size={16} />
              </button>
            ))}
            {!matches.length && (
              <p>
                {total
                  ? 'No matches. Try another phrase.'
                  : mode === 'highlights'
                    ? 'No more reference entries to add. Highlight a passage in the reader to save one.'
                    : 'No more notes to add. Try a reference entry or write your own idea.'}
              </p>
            )}
          </div>
          {matches.length > 0 && (
            <small className="muted">
              ↑ ↓ to choose · Enter to add{matches.length === 48 ? ' · Type to narrow the list' : ''}
            </small>
          )}
        </>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <label className="board-field">
            Idea or question
            <input
              autoFocus
              value={idea}
              maxLength={240}
              onChange={(e) => compose(e.target.value)}
              placeholder="What else could explain this?"
            />
          </label>
          <label className="board-field">
            Details (optional)
            <textarea rows={3} value={memo} onChange={(e) => comment(e.target.value)} />
          </label>
          <Submit label="Add idea" disabled={!idea.trim()} />
        </form>
      )}
    </div>
  )
}
function Inspect({ board, item }: { board: Board; item: Evidence }) {
  const { data, write, show, openSource, openNote } = useWorkspace()
  const { ask } = useContext(Controls)
  const [lane, place] = useState(item.lane)
  const [title, set] = useState(item.title)
  const [memo, comment] = useState(item.memo || '')
  const note = item.noteId
    ? indexNotes(data.notes).byId.get(item.noteId)
    : entryForSource(data, item.source)
  const onMap = item.noteId && isMember(board, item.noteId)
  const source = item.source ?? note?.source
  const original = !!source && data.books.some((b) => b.id === source.bookId)
  function save() {
    const next = { ...item, lane, memo: memo.trim(), title: title.trim() }
    if (next.title !== item.title || next.lane !== item.lane || next.memo !== (item.memo || ''))
      write((d) => putBoard(d, { ...board, items: board.items.map((i) => (i === item ? next : i)) }))
    show(null)
  }
  return (
    <form
      className="board-panel stack"
      data-unsaved={title !== item.title || lane !== item.lane || memo !== (item.memo || '')}
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <h2>{item.noteId || source ? pinLabel(data, item) : 'Your idea'}</h2>
      {!source && !item.noteId && (
        <label className="board-field">
          Idea or question
          <input required maxLength={240} value={title} onChange={(e) => set(e.target.value)} />
        </label>
      )}
      {item.noteId && !note && (
        <p>
          The linked note was removed. Recover it from Note history or remove this item from the board.
          {data.noteHistory?.some((h) => h.note.id === item.noteId) && (
            <>
              {' '}
              <button
                type="button"
                className="inline-action"
                onClick={() => {
                  save()
                  show({ kind: 'history', id: item.noteId })
                }}
              >
                Note history
              </button>
            </>
          )}
        </p>
      )}
      {(note || source) && (
        <div className="board-clip" role="region" aria-label="Selected material" tabIndex={0}>
          <p>{pinText(data, item)}</p>
          <div className="row wrap">
            {note && (
              <button
                type="button"
                className="inline-action"
                onClick={() => {
                  save()
                  openNote(note.id)
                }}
              >
                <FileText size={15} />
                Open {roleNames[roleOf(note)].toLowerCase()}
              </button>
            )}
            {note && !isMain(note) && (
              <button
                type="button"
                className="inline-action"
                onClick={() => {
                  save()
                  show(develop(note))
                }}
              >
                <Plus size={15} />
                Create main note
              </button>
            )}
            {source && original && (
              <button
                type="button"
                className="inline-action"
                onClick={() => {
                  save()
                  openSource(source)
                }}
              >
                <BookOpen size={15} />
                Read in context
              </button>
            )}
            {source && !original && <small>Original book removed</small>}
          </div>
        </div>
      )}
      <LanePicker lane={lane} select={place} />
      <label className="board-field">
        Why it matters
        <textarea
          data-initial-focus
          rows={3}
          placeholder="What does this change about your answer?"
          value={memo}
          onChange={(e) => comment(e.target.value)}
        />
      </label>
      <Submit label="Save changes" disabled={!item.noteId && !source && !title.trim()} />
      <button
        className="inline-action danger-text board-delete"
        type="button"
        onClick={() =>
          ask({
            kind: 'confirm',
            title: onMap ? 'Remove this evidence?' : 'Remove from this board?',
            description: onMap
              ? 'The note keeps its place on the map. Its evidence role and board comment will be removed.'
              : 'This removes the item and its board comment. Library notes and highlights stay in place.',
            label: 'Remove item',
            action: () =>
              write((d) => putBoard(d, { ...board, items: board.items.filter((i) => i !== item) })),
          })
        }
      >
        <Trash2 size={15} />
        {onMap ? 'Remove from evidence' : 'Remove from board'}
      </button>
    </form>
  )
}
function Publish({ board, repairOf }: { board: Board; repairOf?: string }) {
  const { data, store, write, openNote, toast } = useWorkspace()
  const [initialTitle] = useState(() => suggestTitle(data, board))
  const [predecessor, setPredecessor] = useState<string>()
  const [title, rename] = useState(initialTitle)
  const [outline, include] = useState(board.publication?.includeOutline ?? true)
  const [initialQuestion] = useState(() => synthesisQuestion(board))
  const [q, question] = useState(initialQuestion)
  const [edited, setEdited] = useState<string>()
  const answer = edited ?? board.draft
  const duplicate = useMemo(() => hasSynthesisCard(data, q, answer), [data.cards, q, answer])
  const [create, make] = useState(!board.resultId && !duplicate && /[?？؟]$/.test(initialQuestion))
  const { sources, missing, members, relink, notes, stale } = useMemo(() => {
    const sources = passagesWithoutNotes(board, data.notes).size
    const missing = unavailableNotes(board.items, data.notes, board.structure).size
    const members = board.structure?.steps.filter((s) =>
      indexNotes(data.notes).byId.has(s.noteId),
    ).length
    const state =
      repairOf && repairOf === board.resultId && !board.hidden
        ? publicationState(data, board)
        : undefined
    const broken = state?.status === 'broken' ? state : undefined
    const relink = broken ? broken.passageGaps.size - sources : 0
    return {
      sources,
      missing,
      members,
      relink,
      notes: broken?.noteGaps.size ?? 0,
      stale: !!repairOf && !broken,
    }
  }, [board, data.notes, repairOf])
  const ok =
    !stale &&
    validPredecessor(data.notes, undefined, predecessor) &&
    !!cleanTitle(title) &&
    !!board.draft.trim() &&
    (!create || (!!q.trim() && !!answer.trim() && !duplicate))
  function save() {
    if (!ok) return
    const latest = store.snapshot().data
    if (repairOf && (getBoard(latest, board.id) !== board || latest.notes !== data.notes))
      return toast('The board or its sources changed. Check the citations and try again.')
    const result = publish(latest, board, {
      title,
      predecessor,
      includeOutline: outline,
      question: create ? q : undefined,
      answer: create ? answer : undefined,
      repairOf,
    })
    if (result.data !== latest) {
      write(() => result.data)
      afterSave(store, () =>
        toast(create ? 'Main note and flashcard saved' : 'Synthesis saved as a main note'),
      )
    }
    openNote(result.note.id)
  }
  return (
    <form
      className="board-panel stack"
      data-unsaved={q !== initialQuestion || title !== initialTitle || answer !== board.draft}
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <h2>{board.resultId ? 'Save new version' : 'Save synthesis'}</h2>
      {stale ? (
        <p role="alert">The saved note or its links changed. Return to Studio to check the board.</p>
      ) : (
        <p>
          {repairOf
            ? 'The new version uses your board draft. The earlier note keeps your edits and review schedule.'
            : board.resultId
              ? 'This creates a separate main note. Earlier main notes and review schedules stay as they are.'
              : 'Save a new main note linked to your material. Your board stays available.'}
        </p>
      )}
      {!!notes && (
        <small className="board-info">
          {notes} {board.structure ? '' : 'pinned '}
          {notes === 1 ? 'note' : 'notes'} will be linked again.
        </small>
      )}
      {!!relink && (
        <small className="board-info">
          {relink}{' '}
          {relink === 1
            ? 'passage will link to an existing reference entry.'
            : 'passages will link to existing reference entries.'}
        </small>
      )}
      {!stale && !!sources && (
        <small className="board-info">
          {sources}{' '}
          {sources === 1
            ? 'passage will become a new reference entry'
            : 'passages will become new reference entries'}{' '}
          with the original citation.
        </small>
      )}
      {!stale && !!missing && (
        <small className="board-info">
          {missing} unavailable {missing === 1 ? 'note' : 'notes'} will be skipped. Check Note history
          before saving if you need to recover them.
        </small>
      )}
      <label className="board-field">
        Main note title
        <input data-initial-focus value={title} onChange={(e) => rename(e.target.value)} />
      </label>
      <Placement predecessor={predecessor} onChange={setPredecessor} />
      <label className="row">
        <input type="checkbox" checked={outline} onChange={(e) => include(e.target.checked)} />
        Include the outline and comments
      </label>
      {!stale && !!members && (
        <small className="muted">
          {members} map {members === 1 ? 'note stays' : 'notes stay'} linked even without the outline.
          {outline && ' The outline includes the premise, order and reasons.'}
        </small>
      )}
      <label className="row">
        <input type="checkbox" checked={create} onChange={(e) => make(e.target.checked)} />
        Also create a flashcard
      </label>
      {create && (
        <>
          <label className="board-field">
            Review question
            <textarea
              className="synthesis-question"
              rows={3}
              value={q}
              onChange={(e) => question(e.target.value)}
            />
          </label>
          {duplicate && (
            <small className="board-info" role="status">
              This question and answer already exist in Synthesis. Edit either side or leave the
              flashcard unchecked.
            </small>
          )}
          <div className="board-field">
            <div className="between wrap">
              <label className="row" htmlFor="synthesis-answer">
                <Layers size={14} /> Review answer
              </label>
              {answer !== board.draft && (
                <button type="button" className="inline-action" onClick={() => setEdited(undefined)}>
                  Use full synthesis
                </button>
              )}
            </div>
            <textarea
              id="synthesis-answer"
              rows={3}
              value={answer}
              aria-describedby="synthesis-answer-hint"
              onChange={(e) => setEdited(e.target.value)}
            />
            <small id="synthesis-answer-hint" className="muted">
              Keep one idea on this flashcard in the Synthesis deck. Your full draft stays in the note.
            </small>
          </div>
        </>
      )}
      <div className="board-submit between wrap sticky-actions">
        <small className="muted">{modifierKey} + Enter</small>
        <Submit label={create ? 'Save main note and flashcard' : 'Save main note'} disabled={!ok} />
      </div>
    </form>
  )
}

export default function BoardDialogs({ action: o }: { action: StudioAction }) {
  const { data } = useWorkspace()
  if (o.kind === 'boards') return <ChooseBoard />
  if (o.kind === 'newBoard') return <NameBoard />
  if (o.kind === 'pin') return <PinToBoard material={o.material} />
  const board = 'boardId' in o ? getBoard(data, o.boardId) : undefined
  if (!board) return <p>This board is no longer in your library.</p>
  if (board.hidden && o.kind !== 'renameBoard')
    return <p>Show sources in Studio before working with this board.</p>
  switch (o.kind) {
    case 'renameBoard':
      return <NameBoard board={board} />
    case 'collect':
      return <Collect board={board} initial={o.lane} />
    case 'evidence': {
      const item = board.items.find((i) => i.id === o.itemId)
      return item ? <Inspect board={board} item={item} /> : <p>This item has been removed.</p>
    }
    case 'publish':
      return <Publish board={board} repairOf={o.repairOf} />
  }
}
