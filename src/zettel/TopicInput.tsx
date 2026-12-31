import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { tagsOf, useWorkspace } from '../context'
import {
  completeTopic,
  normalizeTopics,
  parseTopics,
  topicLine,
  topicMatches,
  topicRange,
} from './topics'
import './TopicInput.css'

type Edit = { raw: string; formatted: string; caret: number; closed?: boolean }

/** Keep separators while typing. Only normalized topics belong in a draft. */
export function TopicInput({
  tags,
  onChange,
  readOnly,
  label = 'Topics',
}: {
  tags: string[]
  onChange: (next: string[]) => void
  readOnly?: boolean
  label?: string
}) {
  const { data } = useWorkspace()
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const restore = useRef<number | null>(null)
  const composing = useRef(false)
  const [editing, edit] = useState<Edit>()
  const [active, select] = useState(-1)
  const formatted = topicLine(tags)
  const current = editing?.formatted === formatted ? editing : undefined
  const raw = current?.raw ?? formatted
  const range = topicRange(raw, current?.caret ?? raw.length)
  const topics = useMemo(() => normalizeTopics(tagsOf(data.notes).map(([tag]) => tag)), [data.notes])
  const matches = current && !current.closed && !readOnly ? topicMatches(raw, range, topics) : []
  const open = matches.length > 0

  // A transformed controlled value would otherwise jump to the end of the field.
  useLayoutEffect(() => {
    if (restore.current !== null) {
      field.current?.setSelectionRange(restore.current, restore.current)
      restore.current = null
    }
  })
  useLayoutEffect(() => {
    if (!open) return
    const box = field.current!
    const menu = list.current!
    const parent = box.closest('dialog, .reader-panel')
    const header = parent?.querySelector(':scope > header')
    const footer = parent?.querySelector('.sticky-actions')
    const viewport = window.visualViewport
    function fit() {
      const frame = parent?.getBoundingClientRect()
      const y = viewport?.offsetTop ?? 0
      const bottom = y + (viewport?.height ?? window.innerHeight)
      const rect = box.getBoundingClientRect()
      // Leave the reader header and the editor's sticky Save actions reachable.
      const above = rect.top - Math.max(y, frame?.top ?? y, header?.getBoundingClientRect().bottom ?? y)
      const below =
        Math.min(bottom, frame?.bottom ?? bottom, footer?.getBoundingClientRect().top ?? bottom) -
        rect.bottom
      const up = above > below || (!!header && above >= 112)
      menu.dataset.side = up ? 'above' : 'below'
      const space = Math.max(44, (up ? above : below) - 10)
      const row = menu.firstElementChild?.getBoundingClientRect().height || 36
      const rows = Math.max(1, Math.min(5, Math.floor((space - 12) / row)))
      menu.style.maxHeight = Math.min(space, rows * row + 12) + 'px'
    }
    box.scrollIntoView({ block: 'nearest' })
    fit()
    parent?.addEventListener('scroll', fit)
    viewport?.addEventListener('resize', fit)
    return () => {
      parent?.removeEventListener('scroll', fit)
      viewport?.removeEventListener('resize', fit)
    }
  }, [open])
  useLayoutEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  function change(text: string, at: number, picked = false) {
    const raw = text.toLowerCase()
    const caret = text.slice(0, at).toLowerCase().length
    const next = parseTopics(raw)
    const token = topicRange(raw, caret)
    if (picked || raw !== text) restore.current = caret
    select(-1)
    edit({
      raw,
      formatted: topicLine(next),
      caret,
      closed: picked || !raw.slice(token.start, caret).trim(),
    })
    onChange(next)
  }
  function pick(topic: string) {
    const next = completeTopic(raw, range, topic)
    change(next.text, next.caret, true)
    field.current?.focus({ preventScroll: true })
  }
  return (
    <div className="topic-input">
      <input
        ref={field}
        className="entry-topics"
        type="text"
        aria-label={label}
        aria-autocomplete="list"
        aria-controls={open ? id : undefined}
        aria-describedby={open ? id + '-hint' : undefined}
        aria-activedescendant={open && matches[active] ? id + '-' + active : undefined}
        placeholder="#topic #another topic"
        value={raw}
        readOnly={readOnly}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onBlur={() => {
          edit(undefined)
          select(-1)
        }}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={(event) => {
          composing.current = false
          change(event.currentTarget.value, event.currentTarget.selectionStart ?? 0)
        }}
        onChange={(event) => {
          const { value, selectionStart } = event.currentTarget
          if (composing.current)
            edit({ raw: value, formatted, caret: selectionStart ?? 0, closed: true })
          else change(value, selectionStart ?? 0)
        }}
        onSelect={(event) => {
          const input = event.currentTarget
          const caret = input.selectionStart ?? 0
          if (!current || composing.current || caret === current.caret) return
          const next = topicRange(raw, caret)
          const closed = input.selectionEnd !== caret || !raw.slice(next.start, caret).trim()
          edit({ raw, formatted, caret, closed })
          select(-1)
        }}
        onKeyDown={(event) => {
          if (
            readOnly ||
            composing.current ||
            event.nativeEvent.isComposing ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            event.shiftKey
          )
            return
          const key = event.key
          if (key === 'ArrowDown' || key === 'ArrowUp') {
            const caret = event.currentTarget.selectionStart ?? 0
            if (event.currentTarget.selectionEnd !== caret) return
            const count = open
              ? matches.length
              : topicMatches(raw, topicRange(raw, caret), topics).length
            if (!count) return
            if (!open) edit({ raw, formatted, caret })
            const first = key === 'ArrowDown' ? 0 : count - 1
            select(
              !open || active < 0 ? first : (active + (key === 'ArrowDown' ? 1 : -1) + count) % count,
            )
          } else if (open && key === 'Escape') {
            edit({ raw, formatted, caret: current!.caret, closed: true })
            select(-1)
          } else if (open && key === 'Enter') {
            // A new topic can also be the prefix of an older one. Commit a
            // suggestion only after the writer has explicitly highlighted it.
            if (matches[active]) pick(matches[active])
            else edit({ raw, formatted, caret: current!.caret, closed: true })
          } else return
          event.preventDefault()
          event.stopPropagation()
        }}
      />
      {open && (
        <span className="sr-only" id={id + '-hint'}>
          Use the arrow keys to choose a topic, Enter to accept, or Escape to dismiss.
        </span>
      )}
      {open && (
        <div className="topic-options" role="listbox" aria-label="Saved topics" ref={list} id={id}>
          {matches.map((tag, i) => (
            <button
              key={tag}
              type="button"
              role="option"
              aria-selected={active === i}
              tabIndex={-1}
              id={id + '-' + i}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(tag)}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
