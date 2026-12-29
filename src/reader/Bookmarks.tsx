import { useState } from 'react'
import { BookmarkCheck, BookmarkPlus, Check, Pencil, Trash2, X } from 'lucide-react'
import type { Book, ReaderProps } from '../types'

export type Bookmark = NonNullable<Book['bookmarks']>[number]

export const byPosition = (a: Bookmark, b: Bookmark) => a.page - b.page || a.fraction - b.fraction

export function bookmarkAt(bookmarks: Bookmark[], page: number, fraction: number, travel?: number) {
  let nearest: Bookmark | undefined
  let distance = Infinity
  let count = 0
  for (const item of bookmarks) {
    if (item.page !== page) continue
    count++
    const gap = Math.abs(item.fraction - fraction)
    if (gap === 0) return item
    if (gap + Number.EPSILON < distance) {
      nearest = item
      distance = gap
    } else if (Math.abs(gap - distance) <= Number.EPSILON) nearest = undefined
  }
  // A browser can truncate the restored scroll offset after reflow. Allow
  // less than one CSS pixel, keeping adjacent whole pixels distinguishable.
  if (distance < 0.002 || (travel && distance + Number.EPSILON < 1 / travel)) return nearest
  // When the whole page fits, a lone bookmark still has an unambiguous target.
  if (travel === 0 && count === 1) return nearest
}

/** A visible snippet makes two positions in the same chapter distinguishable. */
export function describePlace(box: HTMLElement | null, fallback: string) {
  if (!box) return fallback
  const top = box.getBoundingClientRect().top
  for (const block of box.querySelectorAll(
    '.reader-body :is(h1,h2,h3,p,li), .textLayer span[role=presentation]',
  )) {
    if (block.getBoundingClientRect().bottom < top + 14) continue
    const text = block.textContent?.replace(/\s+/g, ' ').trim()
    if (text) return text.length > 72 ? text.slice(0, 70).trimEnd() + '…' : text
  }
  return fallback
}

export function BookmarkList({
  book,
  current,
  onBookmarks,
  toggle,
  jump,
}: Pick<ReaderProps, 'book' | 'onBookmarks'> & {
  current?: Bookmark
  toggle: () => void
  jump: (place: Bookmark) => void
}) {
  const [editing, edit] = useState<Bookmark>()
  const [removing, remove] = useState<Bookmark>()
  const [label, setLabel] = useState('')
  const items = [...(book.bookmarks || [])].sort(byPosition)
  return (
    <div className="reader-bookmarks">
      <button className="btn" onClick={toggle}>
        {current ? (
          <>
            <BookmarkCheck size={16} /> Remove current bookmark
          </>
        ) : (
          <>
            <BookmarkPlus size={16} /> Bookmark this position
          </>
        )}
      </button>
      <p className="reader-empty">
        {items.length
          ? 'Press 1–9 to jump. Workspace Search finds bookmark names across books.'
          : 'Press B while you read to save your place. You can save several places in the same section.'}
      </p>
      {items.map((item, index) => (
        <div key={item.page + '-' + item.fraction} className="reader-place">
          {item === editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (label.trim())
                  onBookmarks(
                    items.map((place) => (place === item ? { ...item, label: label.trim() } : place)),
                  )
                edit(undefined)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  edit(undefined)
                }
              }}
            >
              <input
                autoFocus
                aria-label="Bookmark name"
                value={label}
                maxLength={160}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setLabel(e.target.value)}
              />
              <button
                className="icon-btn"
                type="submit"
                disabled={!label.trim()}
                aria-label="Save bookmark name"
              >
                <Check size={16} />
              </button>
              <button
                className="icon-btn"
                type="button"
                aria-label="Cancel rename"
                onClick={() => edit(undefined)}
              >
                <X size={16} />
              </button>
            </form>
          ) : (
            <>
              <button
                className="reader-place-link"
                aria-current={current === item ? 'location' : undefined}
                onClick={() => jump(item)}
              >
                <small>
                  {book.format === 'pdf' ? 'Page' : 'Section'} {item.page}
                  {item.fraction > 0 && ' · ' + Math.round(item.fraction * 100) + '%'}
                  {index < 9 && <kbd aria-hidden="true">{index + 1}</kbd>}
                </small>
                <span>{item.label}</span>
              </button>
              {removing === item ? (
                <div className="reader-remove-place">
                  <button
                    onClick={() => {
                      onBookmarks(items.filter((place) => place !== item))
                      remove(undefined)
                    }}
                  >
                    Remove
                  </button>
                  <button onClick={() => remove(undefined)}>Cancel</button>
                </div>
              ) : (
                <div>
                  <button
                    className="icon-btn"
                    aria-label="Rename bookmark"
                    title="Rename bookmark"
                    onClick={() => {
                      remove(undefined)
                      edit(item)
                      setLabel(item.label)
                    }}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label="Delete bookmark"
                    title="Delete bookmark"
                    onClick={() => remove(item)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  )
}
