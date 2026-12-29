import {
  useState,
  useMemo,
  createContext,
  useContext,
  useRef,
  useImperativeHandle,
  type Ref,
} from 'react'
import {
  ArrowRight,
  BookOpen,
  FileText,
  Highlighter,
  Layers,
  LibraryBig,
  Lightbulb,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { byDate, relative, useWorkspace, type Overlay } from '../context'
import type { Board, EvidenceLane, Evidence } from '../types'
import { rankedMatches } from '../search'
import { indexNotes, normalize } from '../links'
import { afterSave } from '../drafts'
import { uid, modifierKey } from '../utils'
import {
  addPin,
  cleanTitle,
  getBoard,
  hasPin,
  labels,
  lanes,
  newBoard,
  pinLabel,
  pinText,
  publish,
  putBoard,
  samePassage,
  type Pin,
  type StudioAction,
} from './model'
import './boardDialogs.css'

type Prompt = Extract<Overlay, { kind: 'confirm' }>
const Controls = createContext<{ ask: (p: Prompt) => void; cancel: () => void }>(null!)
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
              if (e.key === 'Enter' && available[0]) go('studio', available[0].id)
            }}
          />
        </label>
      )}
      <div className="board-results">
        {available.map((b) => (
          <button type="button" key={b.id} onClick={() => go('studio', b.id)}>
            <LibraryBig size={18} />
            <span className="grow truncate">
              {b.title}
              <small>
                {b.items.length} {b.items.length === 1 ? 'item' : 'items'} · {relative(b.updated)}
              </small>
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
    </section>
  )
}
function NameBoard({ board }: { board?: Board }) {
  const { write, go } = useWorkspace()
  const { ask } = useContext(Controls)
  const [title, set] = useState(board?.title || '')
  const remove = () =>
    board &&
    ask({
      kind: 'confirm',
      title: 'Delete this board?',
      description:
        '“' +
        board.title +
        '”, its arrangement, comments and draft will be deleted. Saved notes, highlights and cards stay in the library.',
      label: 'Delete board',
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
      <p>Start with a question that invites more than one explanation.</p>
      <label className="board-field">
        Research question
        <input
          autoFocus
          data-initial-focus
          value={title}
          maxLength={180}
          onChange={(e) => set(e.target.value)}
          placeholder="Why do two lakes warm at different rates?"
        />
      </label>
      <Submit label={board ? 'Save changes' : 'Create board'} disabled={!title.trim()} />
      {board && (
        <button type="button" className="inline-action danger-text board-delete" onClick={remove}>
          <Trash2 size={15} />
          Delete board
        </button>
      )}
    </form>
  )
}
function PinToBoard({ material }: { material: Pin }) {
  const { data, show, write, go, toast, store } = useWorkspace()
  const boards = (data.boards ?? []).slice().sort(byDate)
  const [id, setId] = useState(boards[0]?.id || '')
  const existing = boards.find((b) => b.id === id)
  const [title, set] = useState('')
  const [lane, place] = useState<EvidenceLane>('support')
  const [memo, comment] = useState('')
  const duplicate = !!existing && hasPin(existing, material)
  const [visit, open] = useState(false)
  return (
    <form
      className="board-panel stack"
      data-unsaved={!!((!existing && title) || memo)}
      onSubmit={(e) => {
        e.preventDefault()
        if (!existing && !title.trim()) return
        const b = existing ?? newBoard(title)
        if (!duplicate) {
          write((d) => putBoard(d, addPin(b, material, lane, memo)))
          afterSave(store, () => toast('Added to Studio'))
        }
        if (visit || duplicate) go('studio', b.id)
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
      {duplicate ? (
        <p role="status">This item is already on the board.</p>
      ) : (
        <>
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
      <Submit label={duplicate ? 'Open board' : 'Add to board'} disabled={!existing && !title.trim()} />
    </form>
  )
}

function Collect({ board, initial }: { board: Board; initial: EvidenceLane }) {
  const { data, write, show, toast, store } = useWorkspace()
  const [lane, place] = useState(initial)
  const [mode, switchMode] = useState<'notes' | 'highlights' | 'idea'>(
    data.notes.length ? 'notes' : data.highlights.length ? 'highlights' : 'idea',
  )
  const [q, set] = useState('')
  const [cursor, move] = useState(0)
  const [idea, compose] = useState('')
  const [memo, comment] = useState('')
  const { matches, total } = useMemo(() => {
    const rank = rankedMatches<Pin>(q, 48)
    let total = 0
    if (mode === 'notes') {
      const used = new Set(board.items.map((i) => i.noteId))
      for (const n of data.notes.slice().sort(byDate)) {
        if (used.has(n.id)) continue
        total++
        rank.add(
          n.title,
          () => n.body + ' ' + n.tags.join(' '),
          () => ({ noteId: n.id }),
        )
      }
    } else if (mode === 'highlights') {
      for (const { bookId, page, quote, start, end, id } of data.highlights) {
        const pin = { source: { bookId, page, quote, start, end, highlightId: id } }
        if (hasPin(board, pin)) continue
        total++
        rank.add(
          quote,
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
        {(['notes', 'highlights', 'idea'] as const).map((m, i) => {
          const Icon = [FileText, Highlighter, Lightbulb][i]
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
              {['Notes', 'Highlights', 'Own idea'][i]}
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
              placeholder={mode === 'notes' ? 'Find a note or topic…' : 'Find a passage or book…'}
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
                key={m.noteId || m.source?.highlightId}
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
                    ? 'No more highlights to add. Select a passage in the reader and press H to save one.'
                    : 'No more notes to add. Write your own idea or try a highlight.'}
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
  const note = item.noteId ? indexNotes(data.notes).byId.get(item.noteId) : undefined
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
                Open note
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
            title: 'Remove from this board?',
            description:
              'This removes the item and its board comment. Library notes and highlights stay in place.',
            label: 'Remove item',
            action: () =>
              write((d) => putBoard(d, { ...board, items: board.items.filter((i) => i !== item) })),
          })
        }
      >
        <Trash2 size={15} />
        Remove from board
      </button>
    </form>
  )
}
function Publish({ board }: { board: Board }) {
  const { data, store, write, openNote, toast } = useWorkspace()
  const [title, rename] = useState(cleanTitle(board.title))
  const [outline, include] = useState(true)
  const [create, make] = useState(true)
  const [q, question] = useState(board.title)
  const sources = board.items.filter(
    (i) => i.source && !data.notes.some((n) => samePassage(n.source, i.source)),
  ).length
  const missing = board.items.filter(
    (i) => i.noteId && !indexNotes(data.notes).byId.has(i.noteId),
  ).length
  const ok = !!cleanTitle(title) && !!board.draft.trim() && (!create || q.trim().length > 0)
  function save() {
    if (!ok) return
    const result = publish(data, board, {
      title,
      includeOutline: outline,
      question: create ? q : undefined,
    })
    write(() => result.data)
    afterSave(store, () => toast(create ? 'Synthesis and card saved' : 'Synthesis saved'))
    openNote(result.note.id)
  }
  return (
    <form
      className="board-panel stack"
      data-unsaved={q !== board.title || title !== cleanTitle(board.title)}
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <h2>Save synthesis</h2>
      <p>Save a new note linked to your material. Your board stays available.</p>
      {!!sources && (
        <small className="board-info">
          {sources}{' '}
          {sources === 1
            ? 'passage will become a new source note'
            : 'passages will become new source notes'}{' '}
          with the original citation.
        </small>
      )}
      {!!missing && (
        <small className="board-info">
          {missing} missing {missing === 1 ? 'note' : 'notes'} will be skipped. Restore from Note history
          to include them.
        </small>
      )}
      <label className="board-field">
        Note title
        <input data-initial-focus value={title} onChange={(e) => rename(e.target.value)} />
      </label>
      <label className="row">
        <input type="checkbox" checked={outline} onChange={(e) => include(e.target.checked)} />
        Include the outline and comments
      </label>
      <label className="row">
        <input type="checkbox" checked={create} onChange={(e) => make(e.target.checked)} />
        Also make a review card
      </label>
      {create && (
        <>
          <label className="board-field">
            Review question
            <input value={q} onChange={(e) => question(e.target.value)} />
          </label>
          <div className="board-clip" role="region" aria-label="Selected material" tabIndex={0}>
            <small className="row">
              <Layers size={14} />
              Answer · Synthesis deck
            </small>
            <p>{board.draft}</p>
          </div>
        </>
      )}
      <div className="board-submit between wrap">
        <small className="muted">{modifierKey} + Enter</small>
        <Submit label={create ? 'Save note and card' : 'Save note'} disabled={!ok} />
      </div>
    </form>
  )
}

function BoardBody({ action: o }: { action: StudioAction }) {
  const { data } = useWorkspace()
  if (o.kind === 'boards') return <ChooseBoard />
  if (o.kind === 'newBoard') return <NameBoard />
  if (o.kind === 'pin') return <PinToBoard material={o.material} />
  const board = 'boardId' in o ? getBoard(data, o.boardId) : undefined
  if (!board) return <p>This board is no longer in your library.</p>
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
      return <Publish board={board} />
  }
}

// Keep forms mounted while confirming a removal or an accidental dismissal,
// including Esc and clicks outside the native dialog.
export default function BoardDialogs({
  action,
  ref,
}: {
  action: StudioAction
  ref: Ref<{ cancel: () => void }>
}) {
  const { show } = useWorkspace()
  const [pending, ask] = useState<Prompt>()
  const body = useRef<HTMLDivElement>(null)
  const resume = () => {
    ask(undefined)
    requestAnimationFrame(() =>
      body.current?.querySelector<HTMLInputElement>('[data-initial-focus],textarea,input')?.focus(),
    )
  }
  function cancel() {
    if (pending) resume()
    else if (body.current?.querySelector('[data-unsaved=true]'))
      ask({
        kind: 'confirm',
        title: 'Discard changes?',
        description:
          'Your unsaved edits in this window will be lost. The rest of the board will stay as it is.',
        label: 'Discard changes',
        action: () => {},
      })
    else show(null)
  }
  useImperativeHandle(ref, () => ({ cancel }))
  return (
    <Controls.Provider value={{ ask, cancel }}>
      <div
        hidden={!!pending}
        ref={body}
        onKeyDown={(e) => {
          if (
            e.defaultPrevented ||
            e.nativeEvent.isComposing ||
            e.key !== 'Enter' ||
            !(e.ctrlKey || e.metaKey)
          )
            return
          const form = e.target instanceof Element && e.target.closest('form')
          if (form) {
            e.preventDefault()
            if (!e.repeat && !form.querySelector('button[type=submit]:disabled')) form.requestSubmit()
          }
        }}
      >
        <BoardBody action={action} />
      </div>
      {pending && (
        <div className="stack" role="alert">
          <h2>{pending.title}</h2>
          <p>{pending.description}</p>
          <div className="modal-actions wrap">
            <button autoFocus className="btn" onClick={resume}>
              Keep editing
            </button>
            <button
              className="btn danger"
              onClick={() => {
                show(null)
                pending.action()
              }}
            >
              {pending.label}
            </button>
          </div>
        </div>
      )}
    </Controls.Provider>
  )
}
