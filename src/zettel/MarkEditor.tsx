import { Check, Highlighter, Underline } from 'lucide-react'
import { colors, type MarkEdit } from '../marks'
import type { EntryMark } from './entryMark'
import './markEditor.css'

export function MarkSample({ quote, mark }: { quote: string; mark?: EntryMark }) {
  if (!mark || mark.value.hidden) return <>{quote}</>
  return (
    <span className="entry-mark-sample" data-highlight={mark.value.color} data-style={mark.value.style}>
      {quote}
    </span>
  )
}

export function MarkEditor({
  mark,
  disabled,
  onChange,
}: {
  mark: EntryMark
  disabled?: boolean
  onChange: (edit: MarkEdit) => void
}) {
  const { value } = mark
  const { color, style, hidden } = value
  function choose(change: Partial<MarkEdit>) {
    const next = { ...value, hidden: false, ...change }
    if (next.hidden !== hidden || next.color !== color || next.style !== style) onChange(next)
  }
  return (
    <div className="entry-mark-editor">
      <div role="group" aria-label="Highlight style" className="entry-mark-styles">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={!hidden && style === 'highlight'}
          onClick={() => choose({ style: 'highlight' })}
        >
          <Highlighter size={14} /> Highlight
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={!hidden && style === 'underline'}
          onClick={() => choose({ style: 'underline' })}
        >
          <Underline size={14} /> Underline
        </button>
        <button
          type="button"
          title="Hide the mark and keep the entry"
          disabled={disabled}
          aria-pressed={hidden}
          onClick={() => choose({ hidden: true })}
        >
          None
        </button>
      </div>
      <div role="group" aria-label="Highlight color" className="entry-mark-colors">
        <span aria-hidden>{hidden ? 'Color' : color}</span>
        {colors.map((name) => (
          <button
            key={name}
            type="button"
            disabled={disabled}
            title={'Highlight in ' + name}
            aria-label={'Highlight in ' + name}
            data-highlight={name}
            aria-pressed={!hidden && name === color}
            onClick={() => choose({ color: name })}
          >
            <span>{!hidden && name === color && <Check size={14} strokeWidth={3} />}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
