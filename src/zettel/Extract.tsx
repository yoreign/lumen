import { useStudyKeys } from '../navigation/useStudyKeys'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Search, Split } from 'lucide-react'
import { useWorkspace } from '../context'
import { editable } from '../utils'
import { PageButtons } from '../Paged'
import type { Note } from '../types'
import { passages, prepareIdea, selectedPassage } from './passages'
import { develop, isCapture } from './roles'
import './extract.css'

// Rendered superscripts belong to the source list, never to an answer.
// Work on a copy so a partial selection keeps its full citation number
// without disturbing the reader's selection.
function restoreMarkers(copy: ParentNode, keep: boolean) {
  const citations = copy.querySelectorAll<HTMLButtonElement>('.source-reference')
  for (const citation of citations)
    citation.replaceWith(keep && citation.textContent ? '[^' + citation.value + ']' : '')
  return citations.length
}

export function selectedInArticle(
  button: HTMLElement | null,
  target: 'flashcard' | 'idea' = 'flashcard',
): string {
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
  const root = range.commonAncestorContainer
  if ((root instanceof Element ? root : root.parentElement)?.closest('.source-reference')) return ''
  if (!container.querySelector('.source-reference')) return selection.toString().trim()
  const copy = range.cloneContents()
  if (!restoreMarkers(copy, target === 'idea')) return selection.toString().trim()
  for (const block of copy.querySelectorAll('p, h1, h2, h3, h4, h5, h6')) block.after('\n\n')
  for (const line of copy.querySelectorAll('br, li, tr')) line.after('\n')
  return (copy.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}

export function ExtractAction({ note, afterFile }: { note: Note; afterFile?: () => void }) {
  const { active, show } = useWorkspace()
  const trigger = useRef<HTMLButtonElement>(null)
  const captured = useRef('')
  const capture = isCapture(note)
  function start(text: string) {
    if (capture) return show(develop(note, afterFile))
    const article = trigger.current?.closest('article')?.querySelector(':scope > .prose')
    let rendered = article?.textContent
    if (article && text.includes('[^')) {
      const copy = article.cloneNode(true) as Element
      restoreMarkers(copy, true)
      rendered = copy.textContent
    }
    const choice = selectedPassage(note.body, text, rendered ?? '')
    if (choice) show(prepareIdea(note, choice))
    else show({ kind: 'extract', id: note.id })
  }
  useStudyKeys(active, (e) => {
    if (
      e.key !== 'x' ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      editable(e.target) ||
      !trigger.current?.getClientRects().length
    )
      return
    e.preventDefault()
    if (!e.repeat) start(selectedInArticle(trigger.current, 'idea'))
  })
  if (!capture && !note.body.trim()) return null
  return (
    <button
      className={'btn small-btn extract-action' + (capture ? ' primary' : '')}
      aria-label={capture ? 'Create main note' : 'Extract idea'}
      title={
        capture ? 'Create main note from this source (X)' : 'Extract a selection or choose a passage (X)'
      }
      ref={trigger}
      onPointerDown={() => {
        captured.current = selectedInArticle(trigger.current, 'idea')
      }}
      onClick={(e) => {
        const text = (e.detail && captured.current) || selectedInArticle(trigger.current, 'idea')
        captured.current = ''
        start(text)
      }}
    >
      <Split size={15} /> <span>{capture ? 'Create main note' : 'Extract idea'}</span>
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
