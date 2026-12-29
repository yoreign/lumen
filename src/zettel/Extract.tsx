import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, NotebookPen, Search, Split } from 'lucide-react'
import { useWorkspace } from '../context'
import { editable } from '../utils'
import { PageButtons } from '../Paged'
import { drafts } from '../drafts'
import type { Note } from '../types'
import { passages, prepareIdea, selectedPassage, type Extraction } from './passages'
import './extract.css'

function selectedInArticle(button: HTMLElement | null): string {
  const container = button?.closest('article')?.querySelector(':scope > .prose')
  const selection = document.getSelection()
  if (
    !selection ||
    selection.isCollapsed ||
    !container?.contains(selection.anchorNode) ||
    !container.contains(selection.focusNode)
  )
    return ''
  const range = selection.getRangeAt(0)
  // Select a complete Markdown block instead of copying invisible math markup.
  if ([...container.querySelectorAll('.katex')].some((el) => range.intersectsNode(el))) return ''
  return selection.toString().trim()
}

export function ExtractAction({ note }: { note: Note }) {
  const { active, show } = useWorkspace()
  const trigger = useRef<HTMLButtonElement>(null)
  const captured = useRef('')
  function start(text: string) {
    const rendered = trigger.current?.closest('article')?.querySelector(':scope > .prose')?.textContent
    const choice = selectedPassage(note.body, text, rendered ?? '')
    if (choice) show(prepareIdea(note, choice))
    else show({ kind: 'extract', id: note.id })
  }
  useEffect(() => {
    if (!active) return
    function key(e: KeyboardEvent) {
      if (
        e.key !== 'x' ||
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        editable(e.target) ||
        !trigger.current?.getClientRects().length
      )
        return
      e.preventDefault()
      if (!e.repeat) start(selectedInArticle(trigger.current))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!note.body.trim()) return null
  return (
    <button
      className="btn small-btn extract-action"
      aria-label="Extract idea"
      title="Extract a selection or choose a passage (X)"
      ref={trigger}
      onPointerDown={() => {
        captured.current = selectedInArticle(trigger.current)
      }}
      onClick={(e) => {
        const text = (e.detail && captured.current) || selectedInArticle(trigger.current)
        captured.current = ''
        start(text)
      }}
    >
      <Split size={15} /> <span>Extract</span>
    </button>
  )
}

const count = 16
export function PassagePicker({ id }: { id: string }) {
  const { data, show } = useWorkspace()
  const parent = data.notes.find((n) => n.id === id)
  const blocks = useMemo(() => passages(parent?.body ?? ''), [parent])
  const search = useRef<HTMLInputElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const needle = query.trim().toLowerCase()
  const items = needle ? blocks.filter((item) => item.text.toLowerCase().includes(needle)) : blocks
  const page = Math.floor(index / count)
  const start = page * count
  const focus = useRef(false)
  useLayoutEffect(() => {
    if (!focus.current) return
    focus.current = false
    const active = container.current?.querySelectorAll('button')[index - start]
    active?.focus({ preventScroll: true })
    active?.scrollIntoView({ block: 'nearest' })
  })
  if (!parent) return <h2>Note unavailable</h2>
  function jump(index: number) {
    focus.current = true
    setIndex(index)
  }
  function choose(i: number) {
    if (parent && items[i]) show(prepareIdea(parent, items[i]))
  }
  return (
    <div
      className="stack extract-picker"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.ctrlKey || e.altKey || e.metaKey) return
        const typing = e.target === search.current
        if (!typing && e.key === '/') {
          e.preventDefault()
          search.current?.focus()
        } else if (items.length && (e.key === 'ArrowDown' || (!typing && e.key === 'j'))) {
          e.preventDefault()
          jump(typing ? 0 : Math.min(index + 1, items.length - 1))
        } else if (items.length && (e.key === 'ArrowUp' || (!typing && e.key === 'k'))) {
          e.preventDefault()
          jump(typing ? items.length - 1 : Math.max(0, index - 1))
        } else if (typing && e.key === 'Enter') {
          e.preventDefault()
          choose(0)
        }
      }}
    >
      <h2>Extract an idea</h2>
      <p>
        Choose one passage from <strong>{parent.title}</strong>. Your new note will link back here.
      </p>
      {blocks.length > 4 && (
        <label className="row field-search">
          <Search size={16} />
          <input
            ref={search}
            aria-label="Search passages"
            placeholder="Search passages…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setIndex(0)
            }}
          />
        </label>
      )}
      <PageButtons
        label="passages"
        page={page}
        total={Math.ceil(items.length / count)}
        jump={(v) => jump(v * count)}
      />
      <div className="passage-options" ref={container}>
        {items.slice(start, start + count).map((item, i) => (
          <button
            key={i + start}
            onFocus={() => setIndex(i + start)}
            data-initial-focus={i === 0 ? '' : undefined}
            onClick={() => choose(i + start)}
          >
            <span className="grow">
              <small>
                {item.kind} · {i + start + 1}
              </small>
              <span>{item.text.slice(0, 400)}</span>
            </span>
            <ArrowRight size={16} />
          </button>
        ))}
        {!items.length && (
          <span role="status" className="muted">
            No matching passages
          </span>
        )}
      </div>
      <p className="muted extract-hint">
        <kbd>J</kbd> <kbd>K</kbd> to move · <kbd>Enter</kbd> to choose. For a shorter excerpt, select
        text in the note and press <kbd>X</kbd>.
      </p>
    </div>
  )
}

export function hasOpenEdit(id: string) {
  return drafts().some((d) => d.kind === 'note' && d.draft.id === id)
}

export function ExtractionSummary({
  origin,
  title,
  move,
  setMove,
  keepSource,
  setKeepSource,
}: {
  origin: Extraction
  title: string
  move: boolean
  setMove: (value: boolean) => void
  keepSource: boolean
  setKeepSource: (value: boolean) => void
}) {
  const { parent, passage } = origin
  const { data } = useWorkspace()
  const book = data.books.find((b) => b.id === parent.source?.bookId)
  const locked = useMemo(() => hasOpenEdit(parent.id), [parent.id])
  const span = passage.span
  return (
    <div className="extraction-summary stack">
      <div className="row">
        <NotebookPen size={16} />
        <span className="truncate">
          Linked to <b>{parent.title}</b>
        </span>
      </div>
      <details>
        <summary>Original passage</summary>
        <p>{passage.text}</p>
      </details>
      {parent.source && (
        <label>
          <input
            type="checkbox"
            checked={keepSource}
            onChange={(e) => setKeepSource(e.target.checked)}
          />{' '}
          <span className="truncate">
            Keep book citation{' '}
            <small>
              ·{' '}
              {book
                ? book.title + (book.format === 'pdf' ? ' · p. ' : ' · § ') + parent.source.page
                : 'Source removed'}
            </small>
          </span>
        </label>
      )}
      {span && !locked ? (
        <label>
          <input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} /> Replace
          the original passage with a link
        </label>
      ) : (
        <small>
          {locked
            ? 'The original has an unfinished edit. This creates a separate linked note.'
            : 'The original stays intact. Only complete, unambiguous passages can be replaced.'}
        </small>
      )}
      {span && move && (
        <div className="replacement-preview">
          <strong>After saving</strong>
          <p>
            {span.start > 64 && '…'}
            {parent.body.slice(Math.max(0, span.start - 64), span.start)}
            <mark>[[{title.trim() || 'New title'}]]</mark>
            {parent.body.slice(span.end, span.end + 64)}
            {span.end + 64 < parent.body.length && '…'}
          </p>
          <small>
            Use the original note’s history to recover its previous text. Resuming a draft keeps the
            original intact.
          </small>
        </div>
      )}
    </div>
  )
}
