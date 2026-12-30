import { RecallCoach } from '../assistant/Coach'
import { useVisibility } from '../assistant/visibility'
import { roleNames, roleOf } from '../zettel/roles'
import { entryForSource } from '../zettel/references'
import { trial } from '../edition'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { useTour } from '../tour/run'
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Download,
  Eye,
  EyeOff,
  FileText,
  GitFork,
  GripVertical,
  Highlighter,
  Layers,
  Lightbulb,
  Link2Off,
  Map as MapIcon,
  PanelsTopLeft,
  Pencil,
  PenLine,
  Plus,
  TextQuote,
} from 'lucide-react'
import { useWorkspace } from '../context'
import { indexIdeas, indexNotes } from '../links'
import { mapLimit } from '../maps/model'
import { mapLabel, mapped } from '../maps/workspace'
import { download, editable, modifierKey } from '../utils'
import type { Board, Evidence, EvidenceLane } from '../types'
import Outline, { snippet } from './Outline'
import { studioMarkdown } from './markdown'
import {
  arrange,
  getBoard,
  labels,
  lanes,
  passagesWithoutNotes,
  pinLabel,
  pinText,
  publicationState,
  putBoard,
  shift,
  toggleTrial,
  unavailableNotes,
} from './model'
import './boardDialogs.css'
import './studio.css'

const icons = { support: CheckCircle2, challenge: GitFork, question: CircleHelp }
const hints = {
  support: 'What helps explain it?',
  challenge: 'Where does it break down?',
  question: 'What would you test next?',
}
const transferKey = 'application/x-lumen-evidence'
const exportScope =
  'Includes the current draft, outline, evidence, notes and quoted passages. Separate recall attempts stay private.'

function BoardHeader({ board, status }: { board?: Board; status?: string }) {
  const { data, show } = useWorkspace()
  function exportBoard() {
    if (!board || board.hidden) return
    const name = Array.from(board.title.trim().replace(/\s+/g, ' ')).slice(0, 60).join('')
    download(
      new Blob([studioMarkdown(data, board)], { type: 'text/markdown;charset=utf-8' }),
      'Studio - ' + (name || 'Board') + '.md',
    )
  }
  return (
    <>
      <div className="between studio-bar">
        <div className="row">
          <h1>Studio</h1>
          {!!data.boards?.length && (
            <button className="studio-selector" onClick={() => show({ kind: 'boards' })}>
              <PanelsTopLeft size={16} />
              My boards
              <ChevronDown size={14} />
            </button>
          )}
        </div>
        {board && (
          <div className="row studio-files">
            {!board.hidden && (
              <button
                className="inline-action studio-export"
                onClick={exportBoard}
                aria-label="Export board as Markdown"
                aria-description={exportScope}
                title={'Export board as Markdown · ' + exportScope}
              >
                <Download size={16} />
                <span>Export board</span>
              </button>
            )}
            <button className="btn" onClick={() => show({ kind: 'newBoard' })}>
              <Plus size={16} />
              New board
            </button>
          </div>
        )}
      </div>
      <header className="studio-cover">
        <span className="eyebrow">
          <TextQuote size={16} />
          {mapped(board) && !board.hidden
            ? mapLabel(board.structure.kind)
            : board
              ? 'Research question'
              : 'Research boards'}
        </span>
        <h2>
          {board?.title || 'Build an argument from your reading.'}
          {board && (
            <button
              className="icon-btn"
              title="Edit board"
              aria-label="Edit board"
              onClick={() => show({ kind: 'renameBoard', boardId: board.id })}
            >
              <Pencil size={16} />
            </button>
          )}
        </h2>
        {board ? (
          <div className="row studio-count">
            {!board.hidden && (
              <>
                <Layers size={15} />
                {board.structure ? (
                  <span>
                    {board.structure.steps.length} map{' '}
                    {board.structure.steps.length === 1 ? 'note' : 'notes'}
                  </span>
                ) : (
                  <span>
                    {board.items.length} {board.items.length === 1 ? 'item' : 'items'}
                  </span>
                )}
                <i aria-hidden="true" />
              </>
            )}
            <span>{status}</span>
          </div>
        ) : (
          <div>
            <button className="btn" onClick={() => show({ kind: 'newBoard' })}>
              <Plus size={16} />
              Create a board
            </button>
          </div>
        )}
      </header>
    </>
  )
}

// Check only the material revealed on the active tab. Omit missing sources,
// other hidden exercises and any note text not shown in the excerpt.
function StudioRecall({ board, outline }: { board: Board; outline: boolean }) {
  const { data } = useWorkspace()
  const visible = useVisibility()
  const reference = useMemo(() => {
    if (board.hidden) return ''
    if (outline && mapped(board)) {
      const { byId } = indexIdeas(data.notes)
      return board.structure.steps
        .flatMap(({ noteId, reason }) => {
          const note = byId.get(noteId)
          return note && visible.note(note) && visible.text(reason)
            ? [[note.title, reason].filter(Boolean).join(' · ')]
            : []
        })
        .join('\n')
    }
    const { byId } = indexNotes(data.notes)
    return board.items
      .flatMap((item) => {
        const note = item.noteId ? byId.get(item.noteId) : entryForSource(data, item.source)
        if ((item.noteId && !note) || (note && !visible.note(note)) || !visible.source(item.source))
          return []
        const excerpt = [pinLabel(data, item), snippet(pinText(data, item)), item.memo]
          .filter(Boolean)
          .join(' · ')
        return visible.text(excerpt) ? [excerpt] : []
      })
      .join('\n')
  }, [board, data, outline, visible])
  return (
    <RecallCoach attempt={board.last || board.first || ''} prompt={board.title} reference={reference} />
  )
}

function StudioBoard({ board }: { board: Board }) {
  const { data, active, show, write, openNote, store, toast } = useWorkspace()
  const boardId = board.id
  const { run } = useTour()
  const startId =
    run.step === 'studio' ? board.items.find((item) => item.noteId === run.id)?.id : undefined
  const [evidence, setEvidence] = useState(!!startId)
  const outline = !board.hidden && mapped(board) && !evidence
  const switcher = useRef<HTMLDivElement>(null)
  const opened = useRef<string | undefined>(undefined)
  const [over, setOver] = useState<{ lane: EvidenceLane; before?: string }>()
  const [moving, setMoving] = useState('')
  const refs = useRef(new Map<string, HTMLButtonElement>())
  const editor = useRef<HTMLTextAreaElement>(null)
  const paper = useRef<HTMLElement>(null)
  const evidenceScroll = useRef(0)
  const lastItem = useRef('')
  const result = board.resultId && indexNotes(data.notes).byId.get(board.resultId)
  // Older boards have a note ID but no record of what was published.
  // Keep the note easy to open and let its author decide about a revision.
  const legacy = !!result && !board.publication
  const publication = useMemo(
    () => (result && !board.hidden ? publicationState(data, board) : undefined),
    [board, data.notes, result],
  )
  const current = publication?.status === 'current'
  const broken = publication?.status === 'broken' ? publication : undefined
  const unavailable = useMemo(
    () => unavailableNotes(board.items, data.notes, board.structure),
    [board.items, data.notes, board.structure],
  )
  const missing = useMemo(
    () => (broken?.passageGaps.size ? passagesWithoutNotes(board, data.notes) : undefined),
    [broken, board, data.notes],
  )
  const opensNote = !!result && (current || legacy)
  const saveState = store.snapshot().status
  const openLabel = saveState === 'saved' ? 'Open saved synthesis' : 'Open synthesis'
  const publishLabel = board.resultId ? 'Save new version' : 'Save synthesis'
  const groups = lanes.map((lane) => ({ lane, items: board.items.filter((i) => i.lane === lane) }))
  const writing = board.hidden ? board.recall || '' : board.draft
  const controls = useRef<HTMLButtonElement>(null)
  const words = writing.match(/\S+/g)?.length || 0
  function boardStatus() {
    if (board.hidden) return 'Writing from memory'
    if (saveState === 'failed' || saveState === 'conflict') return 'Changes not saved'
    if (current && saveState !== 'saved') return 'Saving…'
    if (current && unavailable.size)
      return unavailable.size === 1 ? '1 note skipped' : unavailable.size + ' notes skipped'
    if (current) return 'Saved'
    if (broken) {
      const notes = broken.noteGaps.size
      const passages = broken.passageGaps.size
      if (notes && passages) return notes + passages + ' missing links'
      if (notes) return notes === 1 ? '1 unlinked note' : notes + ' unlinked notes'
      return passages === 1 ? '1 missing citation' : passages + ' missing citations'
    }
    if (board.structure && unavailable.size)
      return unavailable.size === 1 ? '1 unavailable note' : unavailable.size + ' unavailable notes'
    if (legacy) return 'Earlier synthesis'
    if (result) return 'Revising synthesis'
    if (board.resultId) return 'Saved note removed'
    return board.draft.trim() ? 'Draft in progress' : 'Ready to explore'
  }
  function guidance() {
    if (board.hidden) return board.title
    if (current && saveState !== 'saved')
      return saveState === 'saving'
        ? 'Saving your synthesis. Keep this tab open.'
        : 'This synthesis is still in this tab. Back up your work before reloading.'
    if (current && unavailable.size)
      return 'This version skips unavailable notes. Check Note history to recover them before revising.'
    if (current)
      return 'Edit your draft or material to save a new version. The saved note stays separate.'
    if (broken?.noteGaps.size)
      return 'The saved synthesis leaves out some notes. Save a new version to restore the links.'
    if (broken)
      return 'The saved note no longer cites every passage. Save a new version to restore the links.'
    if (legacy) return 'Open the earlier synthesis to compare before saving a new version.'
    if (board.resultId && !result) return 'The saved note was removed. Your draft is still here.'
    if (board.structure)
      return 'How do the ideas fit together? Use a step as evidence to support or challenge your answer.'
    return 'How do the pieces fit together? Explain it in your own words.'
  }
  function addMaterial() {
    if (!outline) return show({ kind: 'collect', boardId, lane: 'support' })
    if (board.structure.steps.length >= mapLimit)
      return toast('This map already has ' + mapLimit + ' notes.')
    show({ kind: 'mapMembers', boardId })
  }
  function switchMaterial(next: boolean) {
    if (evidence === next) return
    setEvidence(next)
    evidenceScroll.current = 0
    const button = switcher.current?.querySelectorAll('button')[next ? 1 : 0]
    button?.focus({ preventScroll: true })
    requestAnimationFrame(() => {
      if (document.activeElement !== button) return
      const space = paper.current?.closest('.studio-space')
      const view = space?.closest('.view-studio')
      if (space && view && space.getBoundingClientRect().top < view.getBoundingClientRect().top + 55)
        space.scrollIntoView({ block: 'start' })
    })
  }
  function save(changes: Partial<Board>) {
    write((d) => putBoard(d, { ...board, ...changes }))
  }
  function rememberEvidence() {
    const field = editor.current
    const view = field?.closest('.view-studio')
    // Keep the reading position when the paper is partially in view below
    // the last item, but don't overwrite it while already writing.
    if (field && view && field.getBoundingClientRect().bottom > view.getBoundingClientRect().bottom)
      evidenceScroll.current = view.scrollTop
  }
  function focusWriter() {
    editor.current?.focus({ preventScroll: true })
    // Show the question and the save button together where they fit. On a
    // short screen or with the comparison expanded, prioritize the editor.
    paper.current?.scrollIntoView({ block: 'nearest' })
    editor.current?.scrollIntoView({ block: 'nearest' })
  }
  function writeNow() {
    if (!board.hidden) rememberEvidence()
    focusWriter()
  }
  function backToEvidence() {
    const view = paper.current?.closest('.view-studio')
    controls.current?.focus({ preventScroll: true })
    view?.scrollTo(0, evidenceScroll.current)
    if (!evidenceScroll.current)
      view
        ?.querySelector('.studio-item, .studio-prompt, .studio-step')
        ?.scrollIntoView({ block: 'nearest' })
    controls.current?.scrollIntoView({ block: 'nearest' })
  }
  function toggle() {
    if (!board.hidden) rememberEvidence()
    save(toggleTrial(board))
    requestAnimationFrame(board.hidden ? backToEvidence : focusWriter)
  }
  function saveOrReveal() {
    if (board.hidden) toggle()
    else if (opensNote && result) openNote(result.id)
    else if (board.draft.trim())
      show({ kind: 'publish', boardId, repairOf: broken ? board.resultId : undefined })
    else writeNow()
  }
  function focus(id: string) {
    const target = refs.current.get(id)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest' })
  }
  // The starting idea can be in the last column below the fold. Let the
  // shell finish its page reset before bringing that evidence into view.
  useEffect(() => {
    if (!startId || !active || board.hidden || opened.current === startId) return
    const frame = requestAnimationFrame(() => {
      if (!refs.current.has(startId) || editor.current === document.activeElement) return
      opened.current = startId
      focus(startId)
    })
    return () => cancelAnimationFrame(frame)
  }, [startId, active, board.hidden])
  useStudyKeys(active, (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || editable(e.target)) return
    const k = e.key
    if (k === 'w') {
      e.preventDefault()
      writeNow()
      return
    }
    if (
      k === ' ' &&
      (!(e.target instanceof HTMLButtonElement) || !!e.target.closest('.studio-item, .studio-step'))
    ) {
      e.preventDefault()
      if (!e.repeat) toggle()
      return
    }
    if (board.hidden) return
    if (k === 'v' && board.structure) {
      e.preventDefault()
      if (!e.repeat) switchMaterial(!evidence)
      return
    }
    if (k === '/') {
      e.preventDefault()
      if (!e.repeat) addMaterial()
      return
    }
    if (outline || !board.items.length) return
    if (k === 'j' || k === 'k') {
      e.preventDefault()
      const items = groups.flatMap((g) => g.items)
      const i = items.findIndex((i) => i.id === lastItem.current)
      const next =
        i < 0
          ? k === 'j'
            ? 0
            : items.length - 1
          : (i + (k === 'j' ? 1 : -1) + items.length) % items.length
      focus(items[next].id)
    }
    if (
      e.shiftKey &&
      k.startsWith('Arrow') &&
      e.target instanceof HTMLElement &&
      e.target.closest('.studio-item')
    ) {
      e.preventDefault()
      const item = board.items.find((i) => i.id === lastItem.current)
      if (item) {
        const changed = shift(board, item, k)
        if (changed !== board) {
          save(changed)
          requestAnimationFrame(() => focus(item.id))
        }
      }
    }
  })

  function drop(e: DragEvent, lane: EvidenceLane, before?: string) {
    e.stopPropagation()
    e.preventDefault()
    const id = e.dataTransfer.getData(transferKey)
    if (moving && id === moving) {
      const next = arrange(board, id, lane, before)
      if (next !== board) save(next)
    }
    setMoving('')
    setOver(undefined)
  }
  function mark(e: DragEvent, lane: EvidenceLane, before?: string) {
    if (!moving || !e.dataTransfer.types.includes(transferKey)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    if (over?.lane !== lane || over?.before !== before) setOver({ lane, before })
  }
  function itemView(item: Evidence) {
    const target = item.noteId
      ? indexNotes(data.notes).byId.get(item.noteId)
      : entryForSource(data, item.source)
    const Kind = item.noteId ? FileText : item.source ? Highlighter : Lightbulb
    const desc = snippet(pinText(data, item))
    const label = pinLabel(data, item)
    return (
      <button
        className="studio-item"
        data-start={item.id === startId || undefined}
        key={item.id}
        onClick={() => show({ kind: 'evidence', boardId, itemId: item.id })}
        ref={(node) => {
          if (node) refs.current.set(item.id, node)
          else refs.current.delete(item.id)
        }}
        onFocus={() => (lastItem.current = item.id)}
        draggable="true"
        data-over={over?.before === item.id && moving !== item.id}
        data-dragging={moving === item.id}
        onDragStart={(e) => {
          e.dataTransfer.setData(transferKey, item.id)
          e.dataTransfer.effectAllowed = 'move'
          setMoving(item.id)
        }}
        onDragOver={(e) => mark(e, item.lane, item.id)}
        onDrop={(e) => drop(e, item.lane, item.id)}
        onDragEnd={() => {
          setMoving('')
          setOver(undefined)
        }}
      >
        <span className="row studio-kind">
          <Kind size={14} />
          {item.id === startId
            ? 'Starting note'
            : target
              ? roleNames[roleOf(target)]
              : item.noteId
                ? 'Removed note'
                : item.source
                  ? 'Passage'
                  : 'Idea'}
          <GripVertical size={15} />
        </span>
        <strong>{label}</strong>
        {(unavailable.has(item.id) || broken?.noteGaps.has(item.id)) && (
          <span className="row studio-citation">
            <Link2Off size={14} />
            {unavailable.has(item.id) ? 'Note unavailable' : 'Note unlinked'}
          </span>
        )}
        {broken?.passageGaps.has(item.id) && (
          <span className="row studio-citation">
            <Link2Off size={14} />
            {missing?.has(item.id) ? 'Citation missing' : 'Source unlinked'}
          </span>
        )}
        {desc && <span className="studio-snippet">{desc}</span>}
        {item.memo && <span className="studio-memo">{item.memo}</span>}
      </button>
    )
  }
  return (
    <>
      <BoardHeader board={board} status={boardStatus()} />
      <div
        className="between studio-tools"
        data-hidden={!!board.hidden}
        data-mapped={(!!board.structure && !board.hidden) || undefined}
      >
        <div className="row">
          <button
            ref={controls}
            className="btn studio-veil"
            onClick={toggle}
            title="Recall without looking (Space)"
            aria-label={board.hidden ? 'Show sources' : 'Hide sources'}
          >
            {board.hidden ? <Eye size={16} /> : <EyeOff size={16} />}
            <span>{board.hidden ? 'Show sources' : 'Hide sources'}</span>
          </button>
          {!board.hidden && board.structure && (
            <div className="studio-switch" ref={switcher} role="group" aria-label="Writing material">
              <button
                aria-pressed={outline}
                title="Map outline (V)"
                onClick={() => switchMaterial(false)}
              >
                Outline <span aria-hidden="true">{board.structure.steps.length}</span>
              </button>
              <button
                aria-pressed={evidence}
                title="Sources and ideas (V)"
                onClick={() => switchMaterial(true)}
              >
                Sources and ideas <span aria-hidden="true">{board.items.length}</span>
              </button>
            </div>
          )}
          {!board.hidden && board.structure && (
            <span className="muted studio-switch-keys">
              <kbd>J</kbd>
              <kbd>K</kbd> browse · <kbd>V</kbd> switch
            </span>
          )}
          {!board.hidden && !board.structure && (
            <span className="muted">
              Drag to arrange{' '}
              <span>
                or use <kbd>J</kbd>
                <kbd>K</kbd> and <kbd>Shift</kbd> + arrows
              </span>
            </span>
          )}
        </div>
        <div className="row">
          {!board.hidden && (
            <button
              className="btn studio-add"
              onClick={addMaterial}
              aria-label={outline ? 'Add main notes' : 'Add material'}
              title={outline ? 'Add main notes to this map (/)' : 'Add evidence (/)'}
            >
              <Plus size={16} />
              <span>{outline ? 'Add main notes' : 'Add material'}</span>
            </button>
          )}
          <button
            className="btn primary studio-write"
            onClick={writeNow}
            title="Write your synthesis (W)"
          >
            <PenLine size={16} />
            {!board.hidden && board.draft.trim() ? (
              <>
                <span className="studio-wide">Write</span>
                <span className="studio-stacked">{opensNote ? 'Edit draft' : 'Resume draft'}</span>
              </>
            ) : (
              'Write'
            )}
          </button>
        </div>
      </div>
      <div className="studio-space" data-hidden={!!board.hidden} data-outline={outline || undefined}>
        {outline && (
          <Outline
            board={board}
            gaps={broken?.noteGaps}
            missing={publication?.unavailableSteps?.size ? publication.unavailableSteps : undefined}
          />
        )}
        {!board.hidden && !outline && (
          <div className="studio-columns">
            {groups.map(({ lane, items }) => {
              const Icon = icons[lane]
              return (
                <section
                  key={lane}
                  className="studio-column"
                  aria-label={labels[lane]}
                  data-lane={lane}
                  onDragOver={(e) => mark(e, lane)}
                  onDrop={(e) => drop(e, lane)}
                  data-over={over?.lane === lane && !over.before}
                >
                  <div className="row studio-heading">
                    <Icon size={17} />
                    <h3>{labels[lane]}</h3>
                    <span>{items.length}</span>
                    <button
                      className="icon-btn"
                      aria-label={'Add to ' + labels[lane]}
                      title={'Add to ' + labels[lane]}
                      onClick={() => show({ kind: 'collect', boardId, lane })}
                    >
                      <Plus size={17} />
                    </button>
                  </div>
                  {items.map(itemView)}
                  {!items.length && (
                    <button
                      className="studio-prompt"
                      onClick={() => show({ kind: 'collect', boardId, lane })}
                    >
                      <Plus size={17} />
                      {hints[lane]}
                    </button>
                  )}
                </section>
              )
            })}
          </div>
        )}
        <section ref={paper} className="studio-paper" aria-label="Synthesis">
          <div className="row">
            <PenLine size={17} />
            <h3>{board.hidden ? 'Write from memory' : 'Your synthesis'}</h3>
            {!board.hidden && (
              <button
                className="inline-action studio-stacked studio-return"
                aria-label={outline ? 'Back to outline' : 'Back to sources and ideas'}
                onClick={backToEvidence}
              >
                <ArrowUp size={14} /> {outline ? 'Outline' : 'Sources and ideas'}
              </button>
            )}
          </div>
          <p id="studio-guidance" className={board.hidden ? 'studio-question' : undefined}>
            {guidance()}
          </p>
          <textarea
            value={writing}
            ref={editor}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') editor.current?.blur()
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                if (!e.repeat) saveOrReveal()
              }
            }}
            onChange={(e) => save(board.hidden ? { recall: e.target.value } : { draft: e.target.value })}
            rows={board.hidden ? 10 : 7}
            aria-label="Your synthesis"
            aria-describedby="studio-guidance"
            placeholder="Start writing…"
          />
          <div className="between studio-words">
            <span>
              {words} {words === 1 ? 'word' : 'words'}
            </span>
            {writing && (
              <span>
                {saveState === 'saved'
                  ? trial
                    ? 'Saved in trial'
                    : 'Saved locally'
                  : saveState === 'saving'
                    ? 'Saving…'
                    : 'Not saved'}
              </span>
            )}
            <span>{modifierKey} + Enter</span>
          </div>
          {!board.hidden && board.first && (
            <details className="studio-earlier">
              <summary>Compare with first attempt</summary>
              <p>{board.first}</p>
              <StudioRecall board={board} outline={outline} />
              {board.last && board.last !== board.first && (
                <>
                  <h4>Latest attempt</h4>
                  <p>{board.last}</p>
                </>
              )}
              {board.last && !board.draft.includes(board.last) && (
                <button
                  className="inline-action"
                  onClick={() => {
                    save({ draft: [board.draft.trimEnd(), board.last].filter(Boolean).join('\n\n') })
                    writeNow()
                  }}
                >
                  Append attempt to draft
                </button>
              )}
            </details>
          )}
          <button
            className="btn primary"
            onClick={saveOrReveal}
            disabled={!board.hidden && !opensNote && !board.draft.trim()}
          >
            {board.hidden ? (
              <Eye size={16} />
            ) : opensNote ? (
              <ArrowUpRight size={16} />
            ) : (
              <FileText size={16} />
            )}
            {board.hidden ? 'Check against sources' : opensNote ? openLabel : publishLabel}
          </button>
          {!board.hidden && result && !opensNote && (
            <button className="inline-action" onClick={() => openNote(result.id)}>
              {openLabel}
              <ArrowUpRight size={15} />
            </button>
          )}
          {!board.hidden && legacy && board.draft.trim() && (
            <button className="inline-action" onClick={() => show({ kind: 'publish', boardId })}>
              Save new version
            </button>
          )}
          {!board.hidden && !board.structure && (
            <button
              className="inline-action"
              onClick={() => show({ kind: 'mapDetails', boardId })}
              title="Keep this draft and outline your ideas in Maps"
            >
              <MapIcon size={15} /> Map this board
            </button>
          )}
        </section>
      </div>
    </>
  )
}
export default function Studio() {
  const { data, id, go, show } = useWorkspace()
  const board = getBoard(data, id)
  return (
    <div className="studio">
      {board ? (
        <StudioBoard key={board.id} board={board} />
      ) : (
        <>
          <BoardHeader />
          <div className="empty-state">
            <BookOpen size={28} />
            <h2>{id ? 'That board is unavailable' : 'Start with a question'}</h2>
            <p>
              Gather notes, passages and ideas. Look for evidence and exceptions, then explain what you
              learned.
            </p>
            {data.boards?.length ? (
              <button className="btn" onClick={() => show({ kind: 'boards' })}>
                My boards
              </button>
            ) : (
              <button className="btn" onClick={() => go('library')}>
                Open library
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
