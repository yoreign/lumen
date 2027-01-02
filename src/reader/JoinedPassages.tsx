import { useLayoutEffect, useRef, useState } from 'react'
import { Link2, Undo2, X } from 'lucide-react'
import { drafts } from '../drafts'
import { markColor } from '../marks'
import { joinPassages, maxParts, samePassage } from '../passages'
import type { Highlight, Library, PassagePart, Source } from '../types'
import { entryUses } from '../zettel/deletion'
import { entryForSource, sharedMark, sourcesOf } from '../zettel/references'
import type { TextIndex } from './text'

// A saved quotation can grow until it is used as evidence. Never change the
// meaning of an existing citation, or merge two comments into one by accident.
export function extensionIssue(data: Library, source: Source) {
  if (!source.highlightId) return
  const entry = entryForSource(data, source)
  if (!entry || sharedMark(data, source.highlightId))
    return 'Select unmarked text to start a new joined highlight.'
  if (!samePassage(source, entry.source))
    return 'This entry changed. Cancel and select it again to join more text.'
  if (entryUses(data, entry).length || data.flow?.passage?.entryId === entry.id)
    return 'This entry is already linked. Start a new selection to keep its citations intact.'
  const refers = (s?: Source) => entryForSource(data, s)?.id === entry.id
  if (
    drafts().some((d) =>
      d.kind === 'note'
        ? d.draft.id === entry.id || sourcesOf(d.draft).some(refers)
        : d.draft.noteId === entry.id || refers(d.draft.source),
    )
  )
    return 'Finish the draft that uses this entry before adding a passage.'
}

export function combine(data: Library, held: Source[], next: Source) {
  const first = held[0]
  const combined = joinPassages([...held, next])
  if (!combined) return { error: 'Choose a separate passage without overlapping the text already held.' }
  const existing = entryForSource(data, combined)
  if (
    next.highlightId ||
    entryForSource(data, next) ||
    (existing && first.highlightId && existing.id !== first.entryId)
  )
    return { error: 'That passage already has an entry. Select unmarked text instead.' }
  const entryId = first.highlightId ? entryForSource(data, first)?.id : first.entryId
  return { source: { ...combined, highlightId: first.highlightId, entryId } }
}

export function JoinBar({
  held,
  candidate,
  finish,
  undo,
  cancel,
}: {
  held: Source[]
  candidate?: ReturnType<typeof combine>
  finish: () => void
  undo: () => void
  cancel: () => void
}) {
  const count = held.reduce((n, s) => n + (s.parts?.length ?? 1), 0)
  return (
    <div
      className="reader-join-bar"
      role="group"
      aria-label="Join passages"
      onMouseDown={(e) => e.preventDefault()}
    >
      <Link2 size={16} />
      <div role="status">
        <strong>{count} held</strong>
        <span>
          {candidate?.error ??
            (candidate?.source
              ? 'Choose Highlight or Underline to save one entry.'
              : held.length > 1
                ? 'Select more text or save these passages.'
                : 'Select another passage to join it.')}
        </span>
      </div>
      {held.length > 1 && !candidate && (
        <button className="reader-join-save" aria-label="Save joined passages" onClick={finish}>
          Save
        </button>
      )}
      {held.length > 1 && (
        <button title="Remove last held passage" aria-label="Remove last held passage" onClick={undo}>
          <Undo2 size={16} />
        </button>
      )}
      <button title="Cancel join (Esc)" aria-label="Cancel join" onClick={cancel}>
        <X size={15} /> Cancel
      </button>
    </div>
  )
}

export function JoinedPreview({
  parts,
  visit,
}: {
  parts: PassagePart[]
  visit?: (part: PassagePart) => void
}) {
  return (
    <div
      className="reader-joined-preview"
      role="group"
      aria-label={parts.length + ' passages in one reference entry'}
    >
      <span>
        <Link2 size={15} />
        {parts.length} passages
      </span>
      <div>
        {parts.map((part, i) => (
          <span key={i}>
            {i > 0 && <b aria-hidden>…</b>}
            {visit ? (
              <button
                title={'Go to passage ' + (i + 1) + ' · ' + part.quote}
                aria-label={'Go to passage ' + (i + 1)}
                onClick={() => visit(part)}
              >
                {part.quote}
              </button>
            ) : (
              <span title={part.quote}>{part.quote}</span>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}

export function canAdd(held: Source[], source: Source) {
  return held.reduce((n, s) => n + (s.parts?.length ?? 1), source.parts?.length ?? 1) < maxParts
}

type Connector = { id: string; color: string; top: number; left: number; points: number[] }

// Draw in the margin outside the indexed text. No wrapper nodes or
// generated characters can shift offsets, affect copying or reflow a PDF.
export function JoinedLines({
  index,
  marks,
  selected,
}: {
  index: TextIndex
  marks: Highlight[]
  selected?: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const [lines, setLines] = useState<Connector[]>([])
  useLayoutEffect(() => {
    const container = host.current!
    const surface = container.previousElementSibling
    const body = surface?.querySelector('.reader-body')
    if (!surface || !body) return
    const update = () => {
      const origin = container.getBoundingClientRect()
      const gutter = body.getBoundingClientRect().left - origin.left
      const left = Math.max(5, gutter - Math.min(20, gutter / 2))
      const lines: Connector[] = []
      for (const mark of marks) {
        if (!mark.parts) continue
        const points = index
          .ranges(mark)
          .flatMap((range) => {
            const first = range.getClientRects()[0]
            return first ? [first.top + first.height / 2 - origin.top] : []
          })
          .sort((a, b) => a - b)
        if (!points.length) continue
        const top = points[0]
        lines.push({
          id: mark.id,
          color: markColor(mark.color),
          top,
          left,
          points: points.map((y) => y - top),
        })
      }
      // Where space permits, separate links that cross the same lines
      // of text. Prioritize the selected link in a narrow phone margin.
      const lanes = Array<number>(Math.min(4, Math.max(1, Math.floor((left - 8) / 18) + 1))).fill(
        -Infinity,
      )
      lines.sort((a, b) => a.top - b.top)
      for (const line of lines) {
        const lane = lanes.indexOf(Math.min(...lanes))
        const free = lanes.findIndex((bottom) => bottom + 18 <= line.top)
        const i = free < 0 ? lane : free
        line.left -= i * 18
        lanes[i] = Math.max(lanes[i], line.top + line.points.at(-1)!)
      }
      setLines(lines)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(surface)
    observer.observe(body)
    return () => observer.disconnect()
  }, [index, marks])
  return (
    <div ref={host} aria-hidden="true" className="reader-joined-lines">
      {lines.map(({ id, color, top, left, points }) => (
        <div
          key={id}
          data-highlight={color}
          data-selected={id === selected}
          style={{ top, left, height: points.at(-1) }}
        >
          {points.map((y, i) => (
            <i key={i} style={{ top: y }} />
          ))}
          <Link2 size={16} strokeWidth={2.4} />
        </div>
      ))}
    </div>
  )
}
