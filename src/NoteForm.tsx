import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  CircleHelp,
  CornerDownRight,
  FileText,
  Link2,
  Map as MapIcon,
  Plus,
  X,
} from 'lucide-react'
import { NoteCoach } from './assistant/Coach'
import type { Split } from './assistant/guidance'
import { Citation } from './zettel/Citation'
import { MarkEditor } from './zettel/MarkEditor'
import { entryMark } from './zettel/entryMark'
import type { MarkEdit } from './marks'
import { TopicInput } from './zettel/TopicInput'
import { normalizeTopics } from './zettel/topics'
import { SourceEditor } from './zettel/Sources'
import { SplitPreview, type ReviewedSplit } from './zettel/SplitPreview'
import { Placement as NotePlacement } from './zettel/Placement'
import { isMain, validPredecessor } from './zettel/branches'
import { entryName, ensureEntry, entryForSource, sourcesOf, withSources } from './zettel/references'
import { GitBranch, ChevronDown } from 'lucide-react'
import { byDate, useWorkspace } from './context'
import { useEditorFocus } from './navigation/useEditorFocus'
import { uid, modifierKey } from './utils'
import { canUseWikiLink, normalize } from './links'
import { titleMatches } from './search'
import { sameSource, saveNote } from './versions'
import type { Note, NoteRole, Library, Source } from './types'
import { noteLabel, roleNames, inInbox, titleFromText } from './zettel/roles'
import { ExtractionSummary } from './zettel/ExtractionSummary'
import { detachedBody, hasOpenEdit } from './drafts'
import type { Extraction } from './zettel/passages'
import { saveIdea } from './zettel/save'
import { getBoard, putBoard } from './studio/boards'
import { appendSteps, mapLimit, planContinuation, type Placement } from './maps/model'
import { rememberStep } from './maps/workspace'
import './notes.css'
import './maps/placement.css'

// Loading a Markdown renderer should never delay a learner’s first letter.
const Body = lazy(async () => ({ default: (await import('./Notes')).Body }))

export default function NoteForm({
  draft,
  initialMark,
  resumeBody = false,
  mapId,
  continueFrom,
  placement: held,
  extraction,
  onDraft,
  onCite,
  onFinish,
}: {
  draft: Partial<Note>
  initialMark?: MarkEdit
  resumeBody?: boolean
  mapId?: string
  continueFrom?: string
  placement?: Placement
  extraction?: Extraction
  onDraft: (draft: Partial<Note>, placement?: Placement, mark?: MarkEdit) => void
  onCite?: () => void
  onFinish: (savedId?: string, undo?: () => void) => void
}) {
  const { data, write, page, openNote, store, show, toast } = useWorkspace()
  const map = mapId ? getBoard(data, mapId) : undefined
  const addToMap =
    !continueFrom && map?.structure && !map.hidden && map.structure.steps.length < mapLimit
      ? map
      : undefined
  const [placement, setPlacement] = useState<Placement | undefined>(() =>
    continueFrom ? (held ?? { mode: 'follow', reason: '' }) : undefined,
  )
  const target = useMemo(
    () => (continueFrom ? planContinuation(data, mapId, continueFrom) : undefined),
    [data.boards, data.notes, mapId, continueFrom],
  )
  const placementIssue =
    placement &&
    (target?.problem ||
      (placement.mode === 'branch' && !target?.canBranch
        ? 'This step is now at the deepest level. Choose Follow or continue outside the map.'
        : ''))
  const [move, setMove] = useState(false)
  const [keepSource, setKeepSource] = useState(true)
  const [citations, setCitations] = useState(() => sourcesOf(draft))
  const source = keepSource ? citations[0] : undefined
  const [selection, select] = useState<{ start: number; end: number }>()
  const [predecessor, chooseParent] = useState(draft.predecessor)
  const [split, setSplit] = useState<Split>()
  const [title, setTitle] = useState(draft.title ?? '')
  const [role, setRole] = useState<NoteRole>(continueFrom ? 'main' : (draft.role ?? 'main'))
  const [markEdit, setMarkEdit] = useState(initialMark)
  const mark = role === 'reference' ? entryMark(data, source, markEdit) : undefined
  const typeFields = {
    role: role === 'main' && !draft.role ? undefined : role,
    filed: role === draft.role && role !== 'main' ? draft.filed : undefined,
    predecessor: role === 'main' ? predecessor : undefined,
    sources: role === 'main' && keepSource && citations.length ? citations : undefined,
  }
  const [body, setBody] = useState(draft.body ?? '')
  const [question, setQuestion] = useState(draft.question ?? '')
  const [asking, setAsking] = useState(!!draft.question)
  const cue = useRef<HTMLTextAreaElement>(null)
  const linkButton = useRef<HTMLButtonElement>(null)
  const [tags, setTags] = useState(() => normalizeTopics(draft.tags ?? []))
  const [links, setLinks] = useState(draft.links ?? [])
  const [query, setQuery] = useState('')
  const [list, setList] = useState(false)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [cursor, setCursor] = useState(0)
  const [idx, setIdx] = useState(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const focusAfterEdit = useEditorFocus()
  const initial = useRef(true)
  useLayoutEffect(() => {
    if (initial.current) {
      initial.current = false
      // A quick capture starts without a title. Continue writing the
      // thought in the full editor, without moving the caret on later edits.
      if (resumeBody) area.current?.setSelectionRange(body.length, body.length)
      return
    }
    onDraft(
      {
        ...draft,
        ...typeFields,
        title,
        body,
        question,
        source,
        tags,
        links,
      },
      placement,
      markEdit,
    )
  }, [title, body, question, tags, links, source, role, placement, citations, predecessor, markEdit])
  const old = data.notes.find((n) => n.id === draft.id)
  const options = useMemo(
    () => data.notes.filter((n) => n.id !== draft.id).sort(byDate),
    [data.notes, draft.id],
  )
  const ideaOptions = useMemo(() => options.filter(isMain), [options])
  const match = role === 'reference' ? null : body.slice(0, cursor).match(/\[\[([^\[\]\n]*)$/)
  const choices = match ? titleMatches(options, match[1], 5) : []
  const linked = useMemo(() => new Set(links), [links])
  const linkedNotes = useMemo(() => options.filter((n) => linked.has(n.id)), [linked, options])
  function insert(n: Note) {
    if (!match) return
    if (!canUseWikiLink(n.title, data.notes)) {
      setCursor(0)
      return setError('This title cannot identify a single note. Use Link a note or rename it first.')
    }
    setError('')
    const start = cursor - match[0].length
    const text = '[[' + n.title + ']]'
    setBody(body.slice(0, start) + text + body.slice(cursor).replace(/^\]\]/, ''))
    setCursor(0)
    focusAfterEdit(() => {
      area.current?.focus()
      area.current?.setSelectionRange(start + text.length, start + text.length)
    })
  }
  const canFile = extraction?.developing && inInbox(extraction.parent)
  function save(file = false, parts?: ReviewedSplit) {
    if (placementIssue) return
    // A disconnected tab can still retain writing in its recovery export.
    // The store itself prevents publishing over another revision.
    if (store.snapshot().data !== data || store.snapshot().status === 'restoring')
      return setError('The library changed or could not save. Review this draft before trying again.')
    if (role === 'main' && !validPredecessor(data.notes, draft.id, predecessor))
      return setError('Choose an available main note or start a new train.')
    if (links.some((id) => !data.notes.some((n) => n.id === id)))
      return setError('A linked note is unavailable. Check your links.')
    if (role === 'reference' && (!source || !data.books.some((b) => b.id === source.bookId)))
      return setError('This book is unavailable. Copy your comment into a fleeting note to keep it.')
    if (role === 'reference' && !old && entryForSource(data, source))
      return setError('There is already an entry here. Open it to edit the comment.')
    const label =
      role === 'reference' && source
        ? (old?.title ?? entryName(data, source))
        : parts?.first.title || title.trim() || titleFromText(body)
    if (
      parts &&
      (!parts.first.title ||
        !parts.second.title ||
        !parts.first.body ||
        !parts.second.body ||
        /[\[\]\n]/.test(parts.second.title) ||
        normalize(parts.first.title) === normalize(parts.second.title) ||
        options.some((n) => normalize(n.title) === normalize(parts.second.title)))
    )
      return setError('Give the two ideas distinct titles without square brackets.')
    if (role === 'main' && keepSource && citations.some((s) => s.entryId && !entryForSource(data, s)))
      return setError('An entry was removed. Remove it from Sources or choose a replacement.')
    if (!label) return setError('Give your idea a title or write a note first.')
    if (question.trim().length > 4000)
      return setError('Shorten the recall question to 4,000 characters or fewer.')
    if (role !== 'reference' && /[\[\]\n]/.test(label))
      return setError('Use a title without square brackets so you can link to it.')
    if (role !== 'reference' && options.some((n) => normalize(n.title) === normalize(label)))
      return setError('A note already uses this title. Give this idea a unique name.')
    if (extraction) {
      if (move && !title.trim()) return setError('Give the link a title before replacing the passage.')
      if (!body.trim()) return setError('Write the idea in the note before saving.')
      if (!data.notes.includes(extraction.parent))
        return setError('The original note has changed. Reopen it before extracting this passage.')
      if (move && (!extraction.passage.span || hasOpenEdit(extraction.parent.id)))
        return setError(
          'The original cannot be changed right now. Uncheck replacement to save a separate idea.',
        )
    }
    const note: Note = {
      ...draft,
      ...typeFields,
      source,
      id: draft.id ?? uid(),
      title: label,
      body: parts?.first.body ?? body.trim(),
      question: question.trim() || undefined,
      links,
      tags,
      created: draft.created ?? Date.now(),
      updated: Date.now(),
    }
    function bind(library: Library, claim: Note, selected: Source[]) {
      if (!isMain(claim)) return { library, claim }
      const sources = selected.map((s) => {
        if (old && !s.entryId && !s.highlightId && sourcesOf(old).includes(s)) return s
        const result = ensureEntry(library, s)
        library = result.data
        return result.source
      })
      return { library, claim: withSources(claim, sources) }
    }
    function apply(d: Library) {
      const first = bind(d, note, parts?.first.sources ?? sourcesOf(note))
      const next = extraction
        ? saveIdea(first.library, extraction, first.claim, move, file)
        : saveNote(first.library, old, first.claim, markEdit)
      if (!parts) return next
      const second = bind(
        next,
        {
          ...parts.second,
          id: uid(),
          created: Date.now(),
          updated: Date.now(),
          tags,
          links: [],
          predecessor: parts.continueTrain ? note.id : undefined,
        },
        parts.second.sources,
      )
      return saveNote(second.library, undefined, second.claim)
    }
    if (placement && continueFrom && mapId) {
      // The note and its place commit together. Recheck the live board in
      // the write, so a concurrent move cannot leave a stray note or link.
      let inserted = false
      write((d) => {
        const updated = planContinuation(d, mapId, continueFrom).insert?.(note.id, placement)
        if (!updated) return d
        inserted = true
        return putBoard(apply(d), updated)
      })
      if (!inserted) return setError('The map changed. Check this placement before saving.')
      rememberStep(store, mapId, note.id)
    } else {
      if (addToMap) rememberStep(store, addToMap.id, note.id)
      write((d) => {
        const next = apply(d)
        return addToMap ? putBoard(next, appendSteps(addToMap, [note.id])) : next
      })
    }
    const splitState = store.snapshot().data
    const undo = parts
      ? () => {
          if (store.snapshot().data !== splitState)
            return toast('The library has changed. Review the two notes before editing them.')
          void store.restore(splitState, data, {}).then((result) => {
            if (result !== 'saved') return toast('The library changed. Both notes are still saved.')
            show({
              kind: 'note',
              draft: { ...note, id: draft.id, title, body },
              mapId,
              continueFrom,
              placement,
              extraction,
            })
            toast('Split undone · Original draft reopened')
          })
        }
      : undefined
    onFinish(note.id, undo)
    if (file && extraction?.afterFile) extraction.afterFile()
    else if (page === 'notes') openNote(note.id)
  }
  if (split)
    return (
      <SplitPreview
        proposal={split}
        sources={keepSource ? citations : []}
        links={links}
        predecessor={predecessor}
        error={error}
        onAccept={(parts) => save(false, parts)}
        cancel={() => {
          setSplit(undefined)
          setError('')
        }}
      />
    )
  return (
    <form
      className={
        'note-form stack' +
        (role === 'reference'
          ? ' reference-editor'
          : placement
            ? ' continuing'
            : extraction
              ? ' extracting'
              : '')
      }
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          if (!e.repeat) save(!!canFile && e.shiftKey)
        }
      }}
    >
      <div className="between wrap note-heading">
        <h2>
          {placement
            ? 'Continue a thought'
            : extraction?.developing
              ? 'Create main note'
              : extraction
                ? 'Extract an idea'
                : draft.id
                  ? 'Edit ' + roleNames[role].toLowerCase()
                  : 'New ' + roleNames[role].toLowerCase()}
        </h2>
        {onCite && !title && !body && !tags.length && !asking && !links.length && !list && (
          <button type="button" className="inline-action" onClick={onCite}>
            <Link2 size={16} /> Cite in existing main note
          </button>
        )}
        {draft.id && role === 'fleeting' && draft.source && (
          <button type="button" className="inline-action" onClick={() => setKeepSource(!keepSource)}>
            {keepSource ? 'Remove citation' : 'Keep citation'}
          </button>
        )}
      </div>
      {mapId && !continueFrom && (
        <span className="muted">
          {addToMap
            ? 'Adding to ' + addToMap.title
            : 'Map full or unavailable. Save as a separate note.'}
        </span>
      )}
      {role !== 'reference' && (
        <input
          className="note-title-input"
          autoFocus={!resumeBody}
          value={title}
          placeholder={role === 'main' ? 'State your idea in one sentence' : 'Name this thought'}
          aria-label="Note title"
          onChange={(e) => setTitle(e.target.value)}
        />
      )}
      {placement && target && (
        <section className="map-placement" aria-label="Map placement">
          <div className="placement-from">
            <div className="grow">
              {map && (
                <span className="row">
                  <MapIcon size={14} />
                  <span className="truncate">{map.title}</span>
                </span>
              )}
              {target.anchor && <strong title={target.anchor.title}>{target.anchor.title}</strong>}
            </div>
            <div role="group" aria-label="Place new note" aria-describedby="placement-help">
              <button
                type="button"
                aria-pressed={placement.mode === 'follow'}
                disabled={!target.anchor}
                onClick={() => setPlacement({ ...placement, mode: 'follow' })}
              >
                <ArrowDown size={14} /> Follow
              </button>
              <button
                type="button"
                aria-pressed={placement.mode === 'branch'}
                disabled={!target.canBranch}
                onClick={() => setPlacement({ ...placement, mode: 'branch' })}
              >
                <CornerDownRight size={14} /> Branch
              </button>
            </div>
          </div>
          <small id="placement-help" role="status">
            {placementIssue ||
              (placement.mode === 'branch'
                ? 'One level deeper, after the existing branches.'
                : target.canBranch
                  ? 'After this step and its branches, at the same level.'
                  : 'At the same level. This step is too deep for another branch.')}
          </small>
          <label>
            Why here
            <textarea
              aria-label="Why here"
              placeholder="Optional reason for this step"
              maxLength={2000}
              rows={1}
              value={placement.reason}
              onChange={(e) => setPlacement({ ...placement, reason: e.target.value })}
            />
          </label>
          {placementIssue && (
            <div className="placement-fallback">
              <button
                type="button"
                className="inline-action"
                onClick={() => {
                  setBody(detachedBody(body, placement.reason))
                  setPlacement(undefined)
                  setError('')
                }}
              >
                Continue without map
              </button>
              <small>Keep writing as a separate note. Any reason moves into the note text.</small>
            </div>
          )}
        </section>
      )}
      {extraction && (
        <ExtractionSummary
          origin={extraction}
          title={title}
          move={move}
          setMove={setMove}
          canToggleSource={
            citations.length === 1 &&
            sameSource(citations[0], extraction.parent.source) &&
            (!keepSource || !body.includes('[^1]'))
          }
          keepSource={keepSource}
          setKeepSource={setKeepSource}
        />
      )}
      {source && !extraction && role !== 'main' && (
        <Citation source={source} mark={mark} scrollable={role === 'reference'} />
      )}
      {mark && <MarkEditor mark={mark} onChange={setMarkEdit} />}
      {!keepSource && !extraction && (
        <small className="muted">
          Saving removes this citation. Existing flashcards keep their own sources.
        </small>
      )}
      {asking && role !== 'reference' && (
        <div className="note-question stack">
          <div className="between">
            <label htmlFor="note-question">Recall question</label>
            <button
              type="button"
              className="icon-btn"
              title="Remove question"
              aria-label="Remove recall question"
              onClick={() => {
                setQuestion('')
                setAsking(false)
                ;(area.current ?? linkButton.current)?.focus({ preventScroll: true })
              }}
            >
              <X size={15} />
            </button>
          </div>
          <textarea
            id="note-question"
            ref={cue}
            rows={2}
            value={question}
            maxLength={4000}
            placeholder="What would you like to remember about this idea?"
            onChange={(event) => setQuestion(event.target.value)}
          />
          <small>
            Used in Flow and on the front of new flashcards. Existing flashcards stay as written.
          </small>
        </div>
      )}
      <div className="composer">
        <label htmlFor="note-text">{role === 'reference' ? 'Comment' : 'Note'}</label>
        {preview ? (
          <Suspense fallback={<p className="muted">Preparing preview…</p>}>
            <Body
              preview
              text={body || 'Nothing to preview yet.'}
              sources={keepSource ? citations : []}
            />
          </Suspense>
        ) : (
          <textarea
            ref={area}
            autoFocus={role === 'reference'}
            data-initial-focus={resumeBody ? '' : undefined}
            id="note-text"
            rows={placement || source ? 5 : 6}
            value={body}
            placeholder={
              role === 'reference'
                ? 'What stands out? Add a question or a quick interpretation.'
                : role === 'fleeting'
                  ? 'What do you want to come back to?'
                  : extraction?.developing
                    ? 'Explain why this matters. Add an example, exception or [[connection]].'
                    : 'Explain one idea in your own words. Type [[ to link notes.'
            }
            onSelect={(e) => {
              setCursor(e.currentTarget.selectionStart)
              const { selectionStart: start, selectionEnd: end } = e.currentTarget
              select(start === end ? undefined : { start, end })
            }}
            onChange={(e) => {
              setBody(e.target.value)
              setCursor(e.target.selectionStart)
              setIdx(0)
            }}
            onKeyDown={(e) => {
              if (!choices.length || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey) return
              if (['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(e.key)) {
                e.preventDefault()
                e.stopPropagation()
                if (e.key === 'Escape') setCursor(0)
                else if (e.key === 'Enter') insert(choices[idx] ?? choices[0])
                else setIdx((idx + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length)
              }
            }}
          />
        )}
        {role !== 'reference' && (
          <button
            type="button"
            className="inline-action preview-toggle"
            onClick={() => setPreview(!preview)}
          >
            {preview ? 'Write' : 'Preview'}
          </button>
        )}
        {!preview && choices.length > 0 && (
          <div className="wikichoices panel">
            {choices.map((n, i) => (
              <button
                key={n.id}
                type="button"
                className={idx === i ? 'selected' : ''}
                onClick={() => insert(n)}
              >
                <FileText size={15} />
                {noteLabel(n, data.books)}
              </button>
            ))}
          </div>
        )}
      </div>
      {role === 'reference' && (
        <div className="stack">
          <span>Topics</span>
          <TopicInput tags={tags} onChange={setTags} />
        </div>
      )}
      <NoteCoach
        draft={{
          ...draft,
          role,
          title: role === 'reference' ? undefined : title,
          body,
          links,
          source,
          sources: typeFields.sources,
          predecessor,
          tags,
        }}
        candidates={ideaOptions}
        selection={selection}
        onSplit={
          role === 'main' && !move
            ? (next) => {
                setSplit(next)
                setError('')
              }
            : undefined
        }
        onChange={(patch) => {
          if ('title' in patch) setTitle(patch.title ?? '')
          if ('body' in patch) setBody(patch.body ?? '')
          if ('predecessor' in patch && !draft.address) chooseParent(patch.predecessor)
          if (patch.links) setLinks(patch.links)
        }}
      />
      {role !== 'reference' && (
        <div className="note-classification">
          <div className="stack">
            <span>Tags</span>
            <TopicInput label="Tags" tags={tags} onChange={setTags} />
          </div>
          {!extraction &&
            !placement &&
            !draft.id &&
            !draft.source &&
            !citations.length &&
            !predecessor &&
            !mapId && (
              <label className="stack">
                Note type
                <select
                  aria-label="Note type"
                  value={role}
                  onChange={(event) => setRole(event.target.value as NoteRole)}
                >
                  {Object.entries(roleNames)
                    .filter(([value]) => value !== 'reference')
                    .map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                </select>
              </label>
            )}
        </div>
      )}
      {role === 'main' && (
        <>
          <SourceEditor
            sources={keepSource ? citations : []}
            body={body}
            preview={preview}
            update={(next, content) => {
              setKeepSource(true)
              setCitations(next)
              setBody(content)
            }}
            insert={(index) => {
              const at = area.current?.selectionEnd ?? body.length
              const token = '[^' + (index + 1) + ']'
              setBody(body.slice(0, at) + token + body.slice(at))
              const pos = at + token.length
              setCursor(pos)
              focusAfterEdit(() => {
                area.current?.focus()
                area.current?.setSelectionRange(pos, pos)
              })
            }}
          />
          <details className="note-placement" open={!!predecessor || undefined}>
            <summary>
              <GitBranch size={16} />
              <strong>Train of thought</strong>
              <span className="truncate">
                {options.find((n) => n.id === predecessor)?.title ?? 'Start a new train'}
              </span>
              <ChevronDown size={15} />
            </summary>
            <NotePlacement
              predecessor={predecessor}
              onChange={chooseParent}
              noteId={draft.id}
              address={draft.address}
              created={draft.created}
            />
          </details>
        </>
      )}
      {role !== 'reference' && (
        <div className="row wrap">
          {linkedNotes
            .filter((n) => n.id !== extraction?.parent.id)
            .map((n) => (
              <button
                type="button"
                key={n.id}
                className="btn small-btn"
                aria-label={'Unlink ' + noteLabel(n, data.books)}
                onClick={() => {
                  setLinks(links.filter((k) => k !== n.id))
                  linkButton.current?.focus({ preventScroll: true })
                }}
              >
                <span className="truncate">{noteLabel(n, data.books)}</span>
                <X size={14} />
              </button>
            ))}
          <button
            className="inline-action"
            type="button"
            ref={linkButton}
            aria-expanded={list}
            onClick={() => setList(!list)}
          >
            <Link2 size={16} />
            Link a note
          </button>
          {!asking && (
            <button
              className="inline-action"
              type="button"
              onClick={() => {
                setAsking(true)
                focusAfterEdit(() => cue.current?.focus())
              }}
            >
              <CircleHelp size={16} /> Add question
            </button>
          )}
        </div>
      )}
      {list && (
        <div className="link-picker">
          <input
            autoFocus
            aria-label="Search links"
            placeholder="Main note, fleeting note or reference entry…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey) return
              if (e.key === 'Enter') {
                e.preventDefault()
                e.currentTarget.parentElement?.querySelector('button')?.click()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setList(false)
                setQuery('')
                linkButton.current?.focus({ preventScroll: true })
              }
            }}
          />
          {titleMatches(options, query, 8, linked).map((n) => (
            <button
              type="button"
              key={n.id}
              onClick={() => {
                setLinks([...links, n.id])
                setList(false)
                setQuery('')
                linkButton.current?.focus({ preventScroll: true })
              }}
            >
              <Plus size={14} />
              {noteLabel(n, data.books)}
            </button>
          ))}
        </div>
      )}
      <div className="sticky-actions">
        {error && (
          <p role="alert" className="danger-text">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button className="btn" type="button" onClick={() => onFinish()}>
            Cancel
          </button>
          {canFile && (
            <button
              className="btn"
              type="button"
              title={'Save the main note and file this capture (' + modifierKey + '+Shift+Enter)'}
              aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter"
              onClick={() => save(true)}
            >
              {extraction?.parent.role === 'reference' ? 'Save & remove flag' : 'Save & file'}
              <kbd aria-hidden="true">{modifierKey} ⇧ ↵</kbd>
            </button>
          )}
          <button className="btn primary" disabled={!!placementIssue}>
            Save {roleNames[role].toLowerCase()}
            <kbd aria-hidden="true">{modifierKey} ↵</kbd>
          </button>
        </div>
      </div>
    </form>
  )
}
