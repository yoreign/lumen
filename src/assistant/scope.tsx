import { useRef, useState } from 'react'
import { clip } from './local'
import { editorOffset } from './guidance'

// Keep the editor as the only source of truth. A range belongs to one exact
// string and can only reduce the payload, never change the original text.
export function useExcerpt(text: string, limit: number, label = 'Excerpt') {
  const field = useRef<HTMLTextAreaElement>(null)
  const [selection, choose] = useState<{ text: string; start: number; end: number }>()
  const [error, report] = useState('')
  const current = selection?.text === text ? selection : undefined
  const range = current ? text.slice(current.start, current.end) : text
  const value = clip(range, limit)
  const clipped = range.trim().length > value.length
  const start = (current?.start ?? 0) + range.length - range.trimStart().length
  function narrow() {
    const box = field.current
    if (!box || !box.value.slice(box.selectionStart, box.selectionEnd).trim()) {
      report('Select some text in the field first.')
      box?.focus()
      return
    }
    report('')
    choose({
      text,
      start: editorOffset(text, box.selectionStart),
      end: editorOffset(text, box.selectionEnd),
    })
  }
  function reset() {
    choose(undefined)
    report('')
  }
  const adjust = (
    <div className="model-scope">
      <label>
        Choose a shorter excerpt
        <textarea ref={field} aria-label={label} rows={3} readOnly value={text} dir="auto" />
      </label>
      <div className="row wrap">
        <button type="button" className="btn small-btn" onClick={narrow}>
          Use selection
        </button>
        {current && (
          <button type="button" className="inline-action" onClick={reset}>
            Reset excerpt
          </button>
        )}
        {error && <span role="status">{error}</span>}
      </div>
    </div>
  )
  const notice = clipped ? (
    <span className="model-hint">
      Showing the first {limit.toLocaleString()} characters. Choose a shorter excerpt in Adjust.
    </span>
  ) : current ? (
    <span className="model-hint">Excerpt narrowed to your selection.</span>
  ) : null
  return { value, start, adjust, notice, selected: !!current, partial: clipped || !!current }
}
