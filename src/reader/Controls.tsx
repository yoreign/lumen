import { useEffect, useState } from 'react'
import {
  Check,
  GalleryVerticalEnd,
  Highlighter,
  Minus,
  Moon,
  NotebookPen,
  PanelRightOpen,
  PanelsTopLeft,
  Plus,
  X,
} from 'lucide-react'
import type { Source } from '../types'
import { colors, type MarkColor } from './text'

export const themes = ['paper', 'sepia', 'night'] as const
export type Display = {
  theme: (typeof themes)[number]
  serif: boolean
  fontSize: number
  scale: number
}

export function readDisplay(): Display {
  const defaults: Display = {
    theme: document.documentElement.dataset.appearance === 'night' ? 'night' : 'paper',
    serif: true,
    fontSize: 20,
    scale: 100,
  }
  try {
    const stored = JSON.parse(localStorage.getItem('lumen.reader') || '{}')
    if (themes.includes(stored.theme)) defaults.theme = stored.theme
    if (typeof stored.serif === 'boolean') defaults.serif = stored.serif
    if (stored.fontSize >= 14 && stored.fontSize <= 30) defaults.fontSize = Number(stored.fontSize)
    if (stored.scale >= 50 && stored.scale <= 250) defaults.scale = Number(stored.scale)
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
      <div className="reader-themes">
        {themes.map((theme) => (
          <button
            key={theme}
            data-theme={theme}
            aria-pressed={settings.theme === theme}
            onClick={() => update({ ...settings, theme })}
          >
            <i>{settings.theme === theme && <Check size={15} />}</i>
            {theme[0].toUpperCase() + theme.slice(1)}
          </button>
        ))}
      </div>
    </div>
  )
}

export type Clip = { source: Source; rect: DOMRect }

export function PassageActions({
  clip,
  bounds,
  highlight,
  note,
  card,
  margin,
  study,
  pin,
  close,
}: {
  clip: Clip
  bounds: DOMRect
  highlight: (color: MarkColor) => void
  note: () => void
  card: () => void
  margin: () => void
  study: () => void
  pin: () => void
  close: () => void
}) {
  const x = clip.rect.left + clip.rect.width / 2 - bounds.left
  const y = clip.rect.top - bounds.top
  const above = y > 75
  return (
    <div
      className="reader-actions"
      role="group"
      aria-label="Passage actions"
      style={{
        left: Math.max(260, Math.min(bounds.width - 260, x)),
        top: above ? y - 12 : Math.min(bounds.height - 64, clip.rect.bottom - bounds.top + 12),
        translate: above ? '-50% -100%' : '-50% 0',
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {clip.source.highlightId ? (
        <span className="reader-already">
          <Check size={16} /> Saved
        </span>
      ) : (
        <>
          <button title="Highlight (H)" onClick={() => highlight('yellow')}>
            <Highlighter size={16} /> <span>Highlight</span>
          </button>
          <div className="reader-swatches">
            {colors.map((color) => (
              <button
                key={color}
                data-highlight={color}
                onClick={() => highlight(color)}
                aria-label={'Highlight in ' + color}
                title={'Highlight in ' + color}
              />
            ))}
          </div>
        </>
      )}
      <button title="New note (N)" onClick={note}>
        <NotebookPen size={16} /> <span>Note</span>
      </button>
      <button title="Create card (C)" onClick={card}>
        <GalleryVerticalEnd size={16} /> <span>Card</span>
      </button>
      <button title="Write in the margin (M)" aria-label="Write in the margin" onClick={margin}>
        <PanelRightOpen size={16} />
      </button>
      <button title="Study in Flow (Shift+F)" aria-label="Study in Flow" onClick={study}>
        <Moon size={16} />
      </button>
      <button title="Add to Studio (P)" aria-label="Add to Studio" onClick={pin}>
        <PanelsTopLeft size={16} />
      </button>
      <button title="Dismiss" aria-label="Dismiss" onClick={close}>
        <X size={15} />
      </button>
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
