import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { formulas, safeFormula } from './syntax'
import './math.css'

type Props = { source: string; compact?: boolean }

export function Equation(props: Props) {
  return <MathFragment key={(props.compact ? 'small' : 'full') + props.source} {...props} />
}

function MathFragment({ source, compact = false }: Props) {
  const output = useRef<HTMLSpanElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'literal' | 'source'>('loading')
  const [wide, setWide] = useState(false)
  const tex = source.slice(2, -2).trim()
  const display = !compact && !source.startsWith('\\(')
  const allowed = safeFormula(tex)

  useEffect(() => {
    const host = output.current
    if (!host || !allowed) return
    let active = true
    // Import the engine and its local fonts only when a field actually needs math.
    import('./engine')
      .then(({ typeset }) => {
        if (!active) return
        typeset(host, tex, display)
        setStatus('ready')
      })
      .catch(() => {
        if (active) setStatus('literal')
      })
    return () => {
      active = false
      host.replaceChildren()
    }
  }, [allowed, display, tex])

  // Wait for React to remove the loading text before measuring the formula.
  useEffect(() => {
    const host = output.current
    const wrap = host?.parentElement
    if (!host || !wrap || compact || status !== 'ready') return
    const interactive = wrap.closest('a,button')
    const observer = new ResizeObserver(() => {
      const clipped = wrap.scrollWidth > wrap.clientWidth + 1
      if (!interactive) setWide(clipped)
      // An indivisible matrix may still be wider than a row after line
      // wrapping. Keep its source readable without clipping.
      else if (clipped && wrap.clientWidth) setStatus('source')
    })
    observer.observe(wrap)
    if (host.firstElementChild) observer.observe(host.firstElementChild)
    return () => observer.disconnect()
  }, [compact, status])

  if (status === 'source') return <span className="lm-source">{source}</span>
  if (!allowed || status === 'literal')
    return (
      <span className="lm-raw" title="Equation unavailable. Showing the original text.">
        {source}
      </span>
    )

  return (
    <span
      className={'lm-equation' + (display ? ' lm-block' : '')}
      tabIndex={wide ? 0 : undefined}
      title={wide ? 'Scroll horizontally to read the full equation' : undefined}
    >
      <span ref={output} />
      {status === 'loading' && source}
    </span>
  )
}

export const MathText = memo(function MathText({ text, compact }: { text: string; compact?: boolean }) {
  const matches = formulas(text, compact)
  if (!matches.length) return text
  const parts: ReactNode[] = []
  let offset = 0
  for (const { start, end, source } of matches) {
    parts.push(text.slice(offset, start), <Equation key={start} source={source} compact={compact} />)
    offset = end
  }
  parts.push(text.slice(offset))
  return <>{parts}</>
})
