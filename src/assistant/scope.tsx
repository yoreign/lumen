import { useLayoutEffect, useRef, useState } from 'react'
import { clip } from './local'
import { editorOffset } from './guidance'

type Range = { text: string; start: number; end: number }

function ExcerptSelection({
  text,
  label,
  choose,
  cancel,
  reset,
}: {
  text: string
  label: string
  choose: (selection: Range) => void
  cancel?: () => void
  reset?: () => void
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  const [hasText, enable] = useState(false)
  useLayoutEffect(() => {
    const box = field.current!
    const check = () => enable(!!box.value.slice(box.selectionStart, box.selectionEnd).trim())
    check()
    box.addEventListener('select', check)
    box.addEventListener('selectionchange', check)
    return () => {
      box.removeEventListener('select', check)
      box.removeEventListener('selectionchange', check)
    }
  }, [text])
  function narrow() {
    const box = field.current!
    if (!box.value.slice(box.selectionStart, box.selectionEnd).trim()) return
    choose({
      text,
      start: editorOffset(text, box.selectionStart),
      end: editorOffset(text, box.selectionEnd),
    })
  }
  return (
    <div className="model-scope">
      <label>
        {cancel
          ? 'Highlight the words you want to send.'
          : label + ' · Highlight words below to use a shorter excerpt.'}
        <textarea
          ref={field}
          aria-label={label}
          rows={cancel ? 4 : 3}
          readOnly
          autoFocus={!!cancel}
          value={text}
          dir="auto"
        />
      </label>
      <div className="model-actions">
        <button type="button" className="btn small-btn" disabled={!hasText} onClick={narrow}>
          Use highlighted text
        </button>
        {cancel && (
          <button type="button" className="inline-action" onClick={cancel}>
            Cancel selection
          </button>
        )}
        {reset && (
          <button type="button" className="inline-action" onClick={reset}>
            Reset excerpt
          </button>
        )}
      </div>
    </div>
  )
}

// A selection belongs to one exact string. Narrow only the text in the
// request, keeping the source and the learner’s writing intact.
export function useExcerpt(text: string, limit: number, label = 'Excerpt') {
  const [selection, choose] = useState<Range>()
  const [selecting, select] = useState(false)
  const current = selection?.text === text ? selection : undefined
  const range = current ? text.slice(current.start, current.end) : text
  const value = clip(range, limit)
  const clipped = range.trim().length > value.length
  const start = (current?.start ?? 0) + range.length - range.trimStart().length
  const reset = current ? () => choose(undefined) : undefined
  const adjust = <ExcerptSelection text={text} label={label} choose={choose} reset={reset} />
  const notice = clipped ? (
    <span className="model-hint">
      Showing the first {limit.toLocaleString()} characters. Open Adjust to choose a different excerpt.
    </span>
  ) : current ? (
    <span className="model-hint">Excerpt narrowed to your selection.</span>
  ) : null
  const picker = selecting ? (
    <ExcerptSelection
      text={text}
      label={label}
      cancel={() => select(false)}
      choose={(next) => {
        choose(next)
        select(false)
      }}
    />
  ) : (
    <>
      <p dir="auto">{value}</p>
      {clipped && (
        <span className="model-hint">
          Only the first {limit.toLocaleString()} characters shown here will be used.
        </span>
      )}
      <div className="model-actions">
        <button type="button" className="inline-action" onClick={() => select(true)}>
          {current ? 'Change excerpt' : 'Use a shorter excerpt'}
        </button>
        {reset && (
          <button type="button" className="inline-action" onClick={reset}>
            Reset excerpt
          </button>
        )}
      </div>
    </>
  )
  return {
    value,
    start,
    adjust,
    notice,
    selected: !!current,
    partial: clipped || !!current,
    picker,
    selecting,
  }
}
