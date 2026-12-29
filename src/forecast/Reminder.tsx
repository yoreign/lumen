import { ArrowRight, Sunrise } from 'lucide-react'
import { useWorkspace } from '../context'
import { canOpen, opensAt } from './model'
import { useCheckTime, when } from './time'

export function Reminder() {
  const { data, show, now } = useWorkspace()
  const c = data.forecast?.active
  const time = useCheckTime(c, now)
  if (!c) return null
  const ready = canOpen(c, time)
  const message =
    c.phase === 'result'
      ? 'See your result'
      : c.phase === 'grading'
        ? 'Compare your answer'
        : c.phase === 'answering'
          ? 'Resume your answer'
          : ready
            ? 'Your question is ready'
            : 'Opens ' + when(opensAt(c))
  return (
    <button className="check-reminder" aria-keyshortcuts="Q" onClick={() => show({ kind: 'forecast' })}>
      <Sunrise size={20} aria-hidden />
      <span>
        <strong>One-day check</strong>
        <span>{message}</span>
      </span>
      <kbd>Q</kbd>
      <ArrowRight size={17} aria-hidden />
    </button>
  )
}
