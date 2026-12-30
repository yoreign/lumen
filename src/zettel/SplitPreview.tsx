import { useLayoutEffect, useRef, useState } from 'react'
import { GitBranch, Split as SplitIcon } from 'lucide-react'
import { useWorkspace } from '../context'
import type { Split } from '../assistant/guidance'
import type { Source } from '../types'
import { SourceLabel } from './Sources'
import { marker, replaceCitation, sourcesOf } from './references'

type Side = keyof Split
type Idea = Split[Side] & { sources: Source[] }
export type ReviewedSplit = { first: Idea; second: Idea; continueTrain: boolean }

export function SplitPreview({
  proposal,
  sources,
  links,
  predecessor,
  onAccept,
  cancel,
  error,
}: {
  proposal: Split
  sources: Source[]
  links: string[]
  predecessor?: string
  onAccept: (split: ReviewedSplit) => void
  cancel: () => void
  error: string
}) {
  const { data } = useWorkspace()
  const [titles, rename] = useState({ first: proposal.first.title, second: proposal.second.title })
  const [continueTrain, setContinue] = useState(true)
  const parent = data.notes.find((n) => n.id === predecessor)
  const [include, toggle] = useState(() => {
    const markers = (part: Side) =>
      new Set([...proposal[part].body.matchAll(marker)].map((m) => Number(m[1])))
    const first = markers('first'),
      second = markers('second')
    return {
      first: sources.map((_, i) => first.has(i + 1) || !second.has(i + 1)),
      second: sources.map((_, i) => second.has(i + 1)),
    }
  })
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    heading.current?.focus()
    heading.current?.closest('dialog')?.scrollTo(0, 0)
  }, [])
  function idea(part: Side) {
    let next = { title: titles[part].trim(), body: proposal[part].body, sources }
    for (let i = sources.length - 1; i >= 0; i--) if (!include[part][i]) next = replaceCitation(next, i)
    return { ...next, sources: sourcesOf(next) }
  }
  const first = idea('first'),
    second = idea('second')
  return (
    <form
      className="stack split-review"
      onSubmit={(e) => {
        e.preventDefault()
        onAccept({ first, second, continueTrain })
      }}
    >
      <h2 tabIndex={-1} ref={heading} className="row">
        <SplitIcon size={18} /> Review two main notes
      </h2>
      <p className="muted">
        Your original wording is shown below. Keep each source where it belongs. Removing it removes its
        inline markers from that part.
      </p>
      {(['first', 'second'] as const).map((part) => {
        const own = part === 'first'
        const piece = own ? first : second
        return (
          <section key={part} className="stack">
            <label className="stack">
              {own ? 'First main note' : 'Second main note'}
              <input
                value={titles[part]}
                onChange={(e) => rename({ ...titles, [part]: e.target.value })}
              />
            </label>
            <p className="split-prose">{piece.body}</p>
            {sources.map((s, i) => (
              <label key={i} className="row">
                <input
                  type="checkbox"
                  checked={include[part][i]}
                  onChange={(e) =>
                    toggle({
                      ...include,
                      [part]: include[part].map((v, j) => (i === j ? e.target.checked : v)),
                    })
                  }
                />
                <SourceLabel source={s} />
              </label>
            ))}
            {own ? (
              <>
                <span className="row">
                  <GitBranch size={16} />
                  {parent ? 'Continues from ' + parent.title : 'Starts a new train'}
                </span>
                <small>
                  Existing links, flashcards and placement stay with this note.
                  {links.length > 0 &&
                    ' Linked to ' +
                      links
                        .map((id) => data.notes.find((n) => n.id === id)?.title)
                        .filter(Boolean)
                        .join(', ')}
                </small>
              </>
            ) : (
              <label className="row">
                <input
                  type="checkbox"
                  checked={continueTrain}
                  onChange={(e) => setContinue(e.target.checked)}
                />
                Continue from the first main note
              </label>
            )}
          </section>
        )
      })}
      <div className="sticky-actions">
        {error && (
          <p role="alert" className="danger-text">
            {error}
          </p>
        )}
        <div className="modal-actions wrap">
          <button className="btn" type="button" onClick={cancel}>
            Keep together
          </button>
          <button className="btn primary">Save both main notes</button>
        </div>
      </div>
    </form>
  )
}
