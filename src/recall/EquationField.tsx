import {
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react'
import { Sigma } from 'lucide-react'
import { Equation } from '../math/MathText'
import { formulas } from '../math/syntax'

interface FieldProps {
  label: 'Front' | 'Back'
  text: string
  input: RefObject<HTMLTextAreaElement | null>
  change: (text: string) => void
  children: ReactNode
}

export default function EquationField({ label, text, input, change, children }: FieldProps) {
  const deferred = useDeferredValue(text)
  const matches = useMemo(() => formulas(deferred), [deferred])
  const selection = useRef<[number, number] | null>(null)

  useLayoutEffect(() => {
    if (!selection.current || !input.current) return
    input.current.focus()
    input.current.setSelectionRange(...selection.current)
    selection.current = null
  }, [input, text])

  function insert() {
    const target = input.current
    if (!target) return
    const start = target.selectionStart
    const end = target.selectionEnd
    const content = text.slice(start, end) || 'x^2'
    const block = content.includes('\n')
    const wrapped = (block ? '\\[' : '\\(') + content + (block ? '\\]' : '\\)')
    selection.current = [start + 2, start + 2 + content.length]
    change(text.slice(0, start) + wrapped + text.slice(end))
  }
  const button = (
    <button
      type="button"
      className="lc-insert-equation"
      aria-label={'Insert equation on ' + label.toLowerCase()}
      aria-keyshortcuts="Alt+="
      title="Wrap a selection in TeX or insert an example (Alt + =)"
      onMouseDown={(event) => event.preventDefault()}
      onClick={insert}
    >
      <Sigma size={14} /> Equation
    </button>
  )
  return (
    <div
      className="lc-equation-field"
      onKeyDown={(event) => {
        if (event.altKey && event.code === 'Equal' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          if (!event.repeat) insert()
        }
      }}
    >
      {label === 'Front' && button}
      <label>
        {label}
        {children}
      </label>
      {label === 'Back' && button}
      {!!matches.length && (
        <div className="lc-equation-preview" role="group" aria-label={label + ' equation preview'}>
          {matches.slice(0, 6).map((item) => (
            <Equation key={item.start} source={item.source} />
          ))}
          {matches.length > 6 && <small>Previewing the first six equations.</small>}
          <small className="lc-equation-help">Check the TeX syntax of underlined expressions.</small>
        </div>
      )}
    </div>
  )
}
