import { useWorkspace } from '../context'
import { noteLabel } from '../zettel/roles'
import { topicLine } from '../zettel/topics'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  GalleryVerticalEnd,
  Highlighter,
  Link2,
  Underline,
  Minus,
  Moon,
  NotebookPen,
  PanelRightOpen,
  PanelsTopLeft,
  Plus,
  Split,
  X,
} from 'lucide-react'
import type { Note, Source, Highlight, PassagePart } from '../types'
import type { NoteChoices } from './noteAnchors'
import { FlagEntry } from './NotebookActions'
import type { PdfDestination } from './pdfLinks'
import { colors, markColor, type MarkColor, type MarkStyle } from '../marks'
import { JoinedPreview } from './JoinedPassages'

export const themes = ['auto', 'paper', 'sepia', 'night'] as const
export type Display = {
  theme: (typeof themes)[number]
  serif: boolean
  fontSize: number
  scale: number
  noteMarks: boolean
}

export function readDisplay(): Display {
  const defaults: Display = {
    theme: 'auto',
    serif: true,
    fontSize: 20,
    scale: 100,
    noteMarks: true,
  }
  try {
    const stored = JSON.parse(localStorage.getItem('lumen.reader') || '{}')
    if (themes.includes(stored.theme)) defaults.theme = stored.theme
    if (typeof stored.serif === 'boolean') defaults.serif = stored.serif
    if (stored.fontSize >= 14 && stored.fontSize <= 30) defaults.fontSize = Number(stored.fontSize)
    if (stored.scale >= 50 && stored.scale <= 250) defaults.scale = Number(stored.scale)
    if (stored.noteMarks === false) defaults.noteMarks = false
  } catch {
    /* Browser storage may be disabled. */
  }
  return defaults
}

export function DisplayMenu({
  pdf,
  settings,
  update,
  close,
}: {
  pdf: boolean
  settings: Display
  update: (settings: Display) => void
  close: () => void
}) {
  const value = pdf ? settings.scale : settings.fontSize
  const change = (step: number) =>
    update(pdf ? { ...settings, scale: value + step * 10 } : { ...settings, fontSize: value + step })
  return (
    <div className="reader-display" role="group" aria-label="Reading preferences">
      <header>
        <strong>Reading preferences</strong>
        <button aria-label="Close preferences" className="icon-btn" onClick={close}>
          <X size={16} />
        </button>
      </header>
      <div className="reader-setting">
        <span>{pdf ? 'Zoom' : 'Text size'}</span>
        <button
          className="icon-btn"
          disabled={value <= (pdf ? 50 : 14)}
          aria-label={pdf ? 'Zoom out' : 'Smaller text'}
          onClick={() => change(-1)}
        >
          <Minus size={15} />
        </button>
        <output>
          {value}
          {pdf ? '%' : ' px'}
        </output>
        <button
          className="icon-btn"
          disabled={value >= (pdf ? 250 : 30)}
          aria-label={pdf ? 'Zoom in' : 'Larger text'}
          onClick={() => change(1)}
        >
          <Plus size={15} />
        </button>
      </div>
      {pdf ? (
        <button className="btn" onClick={() => update({ ...settings, scale: 100 })}>
          Fit to width
        </button>
      ) : (
        <div className="reader-type">
          <button aria-pressed={settings.serif} onClick={() => update({ ...settings, serif: true })}>
            Serif
          </button>
          <button aria-pressed={!settings.serif} onClick={() => update({ ...settings, serif: false })}>
            Sans
          </button>
        </div>
      )}
      <div className="reader-themes" role="group" aria-label="Page color">
        {themes.map((theme) => (
          <button
            key={theme}
            data-theme={theme}
            title={theme === 'auto' ? 'Follow the workspace appearance' : undefined}
            aria-pressed={settings.theme === theme}
            onClick={() => update({ ...settings, theme })}
          >
            <i>{settings.theme === theme && <Check size={15} />}</i>
            {theme[0].toUpperCase() + theme.slice(1)}
          </button>
        ))}
      </div>
      {'highlights' in CSS && typeof Highlight === 'function' && (
        <button
          className="reader-note-switch"
          role="switch"
          aria-checked={settings.noteMarks}
          title="Shift+N lists linked notes for this page or section"
          onClick={() => update({ ...settings, noteMarks: !settings.noteMarks })}
        >
          Underline linked notes <i aria-hidden />
        </button>
      )}
    </div>
  )
}

export type Clip = { source: Source; rect: DOMRect }

function LinkedNotes({
  choices,
  open,
  close,
}: {
  choices: NoteChoices
  open: (id: string) => void
  close?: () => void
}) {
  const { data } = useWorkspace()
  const labels = choices.notes.map((note) => noteLabel(note, data.books))
  const counts = new Map<string, number>()
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1)
  function labelFor(i: number) {
    const note = choices.notes[i]
    const label = labels[i]
    if (note.role !== 'reference' || counts.get(label) === 1) return label
    const detail = [note.body.trim(), topicLine(note.tags)].filter(Boolean).join(' ')
    return detail ? detail + ' · ' + label : label
  }
  const first = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!choices.point) first.current?.focus({ preventScroll: true })
  }, [choices])
  function keydown(e: KeyboardEvent<HTMLElement>) {
    if (e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return
    const key = e.key.toLowerCase()
    const down = key === 'arrowdown' || key === 'j'
    if (!down && key !== 'arrowup' && key !== 'k') return
    e.preventDefault()
    e.stopPropagation()
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-note]'))
    const i = items.indexOf(e.target as HTMLButtonElement)
    items[Math.max(0, Math.min(items.length - 1, i + (down ? 1 : -1)))]?.focus()
  }
  return (
    <section
      className="reader-note-links"
      aria-label="Linked notes"
      aria-description="Use arrows or j and k to move. Enter opens a note. Esc returns to reading."
      onKeyDown={keydown}
    >
      <header>
        <span>Linked notes · {choices.notes.length}</span>
        {close && (
          <button aria-label="Close linked notes" title="Close (Esc)" onClick={close}>
            <X size={15} />
          </button>
        )}
      </header>
      <div>
        {choices.notes.map((note, i) => (
          <button
            key={note.id}
            data-note
            ref={i === 0 ? first : undefined}
            onClick={() => open(note.id)}
            title={labelFor(i)}
          >
            <FileText size={15} />
            <span>{labelFor(i) || 'Untitled note'}</span>
            <ArrowUpRight size={15} />
          </button>
        ))}
      </div>
    </section>
  )
}

function actionPosition(bounds: DOMRect, clip?: Clip, choices?: NoteChoices): CSSProperties {
  if (choices?.point) {
    const x = choices.point.x - bounds.left
    const click = choices.point.y - bounds.top
    const before = clip ? clip.rect.top - bounds.top : 0
    const after = clip ? bounds.bottom - clip.rect.bottom : 0
    const group = clip?.source.parts && Math.max(before, after) >= 264
    const above = group ? before > after : click > bounds.height / 2
    const y = group ? (above ? before : bounds.height - after) : click
    const edge = Math.min(clip ? 324 : 184, bounds.width / 2)
    return {
      left: Math.max(edge, Math.min(bounds.width - edge, x)),
      top: y + (above ? -22 : 22),
      translate: above ? '-50% -100%' : '-50% 0',
      maxHeight: Math.max(76, (above ? y : bounds.height - y) - 30),
    }
  }
  if (!clip) return { left: '50%', top: '50%', translate: '-50% -50%', maxHeight: 'calc(100% - 28px)' }
  const x = clip.rect.left + clip.rect.width / 2 - bounds.left
  const y = clip.rect.top - bounds.top
  const above = y > 172
  // A long selection can span the viewport. A held passage can even be
  // completely offscreen by the time the reader chooses Save.
  const edge = Math.min(324, bounds.width / 2)
  const top = above
    ? Math.min(bounds.height - 6, y - 12)
    : Math.max(6, Math.min(bounds.height - 156, clip.rect.bottom - bounds.top + 12))
  return {
    left: Math.max(edge, Math.min(bounds.width - edge, x)),
    top,
    translate: above ? '-50% -100%' : '-50% 0',
    maxHeight: (above ? top : bounds.height - top) - 6,
  }
}

type PassagePicker = {
  first: boolean
  last: boolean
  extending: boolean
  toggle: () => void
  move: (step: 1 | -1) => void
}

function TouchTools({ picker, close }: { picker?: PassagePicker; close: () => void }) {
  return (
    <div className="reader-pick-tools" role="group" aria-label="Text selection">
      <span>{picker ? (picker.extending ? 'Tap end' : 'Tap text') : 'Passage'}</span>
      {picker && (
        <>
          <button aria-label="Previous passage" disabled={picker.first} onClick={() => picker.move(-1)}>
            <ChevronUp size={15} /> Previous
          </button>
          <button aria-label="Next passage" disabled={picker.last} onClick={() => picker.move(1)}>
            <ChevronDown size={15} /> Next
          </button>
          <button
            aria-label="Extend selection"
            aria-pressed={picker.extending}
            title="Extend from the first passage"
            onClick={picker.toggle}
          >
            {picker.extending && <Check size={13} />} Extend
          </button>
        </>
      )}
      <button title="Dismiss" aria-label="Dismiss" onClick={close}>
        <X size={16} />
      </button>
    </div>
  )
}

export function PassageActions({
  clip,
  entry,
  choices,
  compact,
  picker,
  follow,
  openNote,
  bounds,
  highlight,
  mark,
  joining,
  join,
  joined,
  visitPart,
  note,
  main,
  card,
  margin,
  study,
  pin,
  close,
}: {
  clip?: Clip
  entry?: Note
  choices?: NoteChoices
  compact: boolean
  picker?: PassagePicker
  follow: (destination: PdfDestination) => void
  openNote: (id: string) => void
  bounds: DOMRect
  highlight: (color?: MarkColor, style?: MarkStyle) => void
  mark?: Highlight
  joining: boolean
  join?: () => void
  joined?: Source
  visitPart: (part: PassagePart) => void
  note: () => void
  main: () => void
  card: () => void
  margin: () => void
  study: () => void
  pin: () => void
  close: () => void
}) {
  const link = choices?.link
  const marked = !joining && !!clip?.source.highlightId
  const parts = joining ? joined?.parts : clip?.source.parts
  const underlined = marked && mark?.style === 'underline'
  const disabled = joining && !joined
  const [colorMenu, setColorMenu] = useState(false)
  useEffect(() => setColorMenu(false), [clip])
  const commentLabel = entry?.body.trim() ? 'Edit comment' : 'Add comment'
  const entryLabel = entry ? 'Edit reference entry' : 'New reference entry'
  return (
    <div
      className="reader-actions"
      data-compact={compact && !!clip}
      style={actionPosition(bounds, clip, choices)}
      onMouseDown={(e) => e.preventDefault()}
    >
      {!!choices?.notes.length && (
        <LinkedNotes choices={choices} open={openNote} close={clip ? undefined : close} />
      )}
      {link && (
        <button className="reader-pdf-follow" onClick={() => follow(link)}>
          Follow link to page {link.page} <ArrowUpRight size={15} />
        </button>
      )}
      {clip && compact && <TouchTools picker={picker} close={close} />}
      {clip && (
        <div className="reader-action-buttons" role="group" aria-label="Passage actions">
          {parts && <JoinedPreview parts={parts} visit={joining ? undefined : visitPart} />}
          {marked ? (
            compact ? (
              <button
                className="reader-already"
                title="Change highlight color"
                aria-label="Marked, change highlight color"
                aria-expanded={colorMenu}
                data-highlight={mark && markColor(mark.color)}
                onClick={() => setColorMenu(!colorMenu)}
              >
                <span className="reader-current-mark">
                  <i />
                  <ChevronDown size={14} />
                </span>{' '}
                <span>Marked</span>
              </button>
            ) : (
              <span className="reader-already" title={underlined ? 'Underlined' : 'Highlighted'}>
                <Check size={16} /> Marked
              </span>
            )
          ) : (
            <button
              title="Highlight (Shift+H)"
              aria-keyshortcuts="Shift+H"
              disabled={disabled}
              onClick={() => highlight(undefined, 'highlight')}
            >
              <Highlighter size={16} /> <span>Highlight</span>
            </button>
          )}
          <button
            title={underlined ? 'Switch to highlight (Shift+H)' : 'Underline (u)'}
            aria-keyshortcuts={underlined ? 'Shift+H' : 'U'}
            disabled={disabled}
            onClick={() => highlight(undefined, underlined ? 'highlight' : 'underline')}
          >
            {underlined ? (
              <>
                <Highlighter size={16} />
                <span>Highlight</span>
              </>
            ) : (
              <>
                <Underline size={16} />
                <span>Underline</span>
              </>
            )}
          </button>
          <div
            className="reader-swatches"
            data-open={compact && colorMenu}
            role="group"
            aria-label="Highlight color"
          >
            {colors.map((color) => (
              <button
                key={color}
                disabled={disabled}
                data-highlight={color}
                onClick={() => highlight(color)}
                aria-pressed={marked && !!mark && markColor(mark.color) === color}
                aria-label={'Highlight in ' + color}
                title={'Highlight in ' + color}
              >
                {compact && color}
              </button>
            ))}
          </div>
          {join && (
            <button
              title={joining ? 'Hold this passage and select another (+)' : 'Join passages (+)'}
              aria-keyshortcuts="Plus"
              aria-label={joining ? 'Add another passage' : 'Join passages'}
              onClick={join}
              disabled={disabled}
            >
              <Link2 size={16} /> <span>{joining ? 'Add another' : 'Join'}</span>
            </button>
          )}
          {!joining && (
            <>
              {entry && <FlagEntry entry={entry} iconOnly />}
              <button
                title={entryLabel + ' (n)'}
                aria-description={entryLabel}
                aria-keyshortcuts="N"
                onClick={note}
              >
                <NotebookPen size={16} /> <span>Entry editor</span>
              </button>
              <button title="Study in Flow (Shift+F)" aria-label="Study in Flow" onClick={study}>
                <Moon size={16} />
                {compact && <span>Flow</span>}
              </button>
              <button title="Add to Studio (p)" aria-label="Add to Studio" onClick={pin}>
                <PanelsTopLeft size={16} />
                {compact && <span>Studio</span>}
              </button>
            </>
          )}
          {!compact && (
            <button title="Dismiss" aria-label="Dismiss" onClick={close}>
              <X size={15} />
            </button>
          )}
          {!joining && (
            <div className="reader-create">
              <button
                title={commentLabel + ' (m)'}
                aria-label={commentLabel}
                aria-keyshortcuts="M"
                onClick={margin}
              >
                <PanelRightOpen size={16} /> <span>{commentLabel}</span>
              </button>
              <button
                title="Create main note (x)"
                aria-label="Create main note"
                aria-keyshortcuts="X"
                onClick={main}
              >
                <Split size={16} /> <span>{compact ? 'Main note' : 'Create main note'}</span>
              </button>
              <button
                title="Create flashcard (c)"
                aria-label="Create flashcard"
                aria-keyshortcuts="C"
                onClick={card}
              >
                <GalleryVerticalEnd size={16} />{' '}
                <span>{compact ? 'Flashcard' : 'Create flashcard'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function PagePicker({
  page,
  pages,
  label,
  visit,
}: {
  page: number
  pages: number
  label: string
  visit: (page: number) => void
}) {
  const [value, setValue] = useState(String(page))
  useEffect(() => setValue(String(page)), [page])
  function submit() {
    const number = Number(value)
    if (Number.isInteger(number) && number >= 1 && number <= pages && number !== page) visit(number)
    else setValue(String(page))
  }
  return (
    <label className="reader-picker">
      <span>{label}</span>
      <input
        aria-label={'Jump to ' + label.toLowerCase()}
        inputMode="numeric"
        value={value}
        style={{ width: Math.max(34, 21 + String(pages).length * 8) }}
        onChange={(e) => setValue(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={submit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setValue(String(page))
            e.currentTarget.select()
          }
        }}
      />
      <span>of {pages}</span>
    </label>
  )
}
