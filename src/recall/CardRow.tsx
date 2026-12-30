import {
  CalendarClock,
  ChevronDown,
  Flag,
  Image as ImageIcon,
  Pause,
  Pencil,
  Play,
  Trash2,
} from 'lucide-react'
import { color } from '../context'
import { intervalLabel, isDue, tomorrow } from './scheduler'
import { References } from './shared'
import FigureView from './FigureView'
import { MathText } from '../math/MathText'
import type { Flashcard, FlashcardsProps } from './types'
import type { DelayedMiss } from './delays'

interface CardRowProps extends FlashcardsProps {
  card: Flashcard
  now: number
  delayedMiss?: DelayedMiss
  expanded: boolean
  extra: boolean
  toggle: () => void
}

function status(card: Flashcard, now: number) {
  if (card.suspended) return 'Suspended'
  if (card.buriedUntil && card.buriedUntil > now) return 'Buried'
  if (isDue(card, now)) return card.schedule ? 'Due now' : 'New'
  const wait = card.due - now
  return wait < 86_400_000
    ? 'In ' + intervalLabel(wait)
    : new Date(card.due).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: new Date(card.due).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric',
      })
}

function LastMiss({ miss }: { miss: DelayedMiss }) {
  const hours = Math.floor(miss.gap / 3_600_000)
  const gap =
    hours < 48
      ? hours + 'h'
      : Math.floor(hours / 24) + 'd' + (hours % 24 ? ' ' + (hours % 24) + 'h' : '')
  const date = new Date(miss.at)
  return (
    <span className="lc-last-miss" title={date.toLocaleString()}>
      {miss.count > 1 && miss.count.toLocaleString() + ' delayed misses · Last '}
      Again after {gap} · {date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
    </span>
  )
}

export default function CardRow(props: CardRowProps) {
  const { card, now, expanded, toggle, onChange, onEdit, onDelete, onReview } = props
  const buried = !!card.buriedUntil && card.buriedUntil > now
  const due = isDue(card, now)
  const { reps = 0, lapses = 0 } = card.schedule ?? {}
  const change = (update: Partial<Flashcard>) => onChange({ ...card, ...update, updated: Date.now() })
  return (
    <article className="lc-card-row">
      <button className="lc-prompt" data-lc-entry aria-expanded={expanded} onClick={toggle}>
        <span className="lc-prompt-deck" title={card.deck}>
          <i className="dot" style={{ background: color(card.deck) }} />
          <span className="truncate">{card.deck}</span>
        </span>
        <span className="lc-prompt-main">
          {card.flagged && <Flag size={14} aria-label="Flagged" fill="currentColor" />}
          {card.figure && <ImageIcon size={16} role="img" aria-label="Has image" />}
          <span>
            <MathText text={card.front} compact={!expanded} />
          </span>
        </span>
        <span className={'lc-due-label' + (due ? ' is-due' : '')}>{status(card, now)}</span>
        <ChevronDown size={16} />
        {props.delayedMiss && <LastMiss miss={props.delayedMiss} />}
      </button>
      {expanded && (
        <div className="lc-expanded">
          {card.figure && <FigureView figure={card.figure} getBlob={props.getBlob} revealed />}
          <p>
            <MathText text={card.back} />
          </p>
          <References {...props} card={card} />
          <div className="lc-row-meta">
            <span>
              {reps} {reps === 1 ? 'review' : 'reviews'} · {lapses} {lapses === 1 ? 'lapse' : 'lapses'}
            </span>
            {!card.suspended && (
              <span>Due {new Date(Math.max(card.due, card.buriedUntil ?? 0)).toLocaleString()}</span>
            )}
          </div>
          <div className="lc-row-actions">
            {!card.suspended && !buried && (
              <button
                className="btn small-btn"
                onClick={() => onReview({ ids: [card.id], practice: !due, allDue: props.extra })}
              >
                <Play size={14} />
                {due ? (props.extra ? 'Review extra flashcard' : 'Review flashcard') : 'Practice'}
              </button>
            )}
            <button onClick={() => onEdit(card)} aria-keyshortcuts="E" title="Edit flashcard (E)">
              <Pencil size={15} />
              Edit
            </button>
            <button aria-pressed={!!card.flagged} onClick={() => change({ flagged: !card.flagged })}>
              <Flag size={15} />
              {card.flagged ? 'Unflag' : 'Flag'}
            </button>
            {!card.suspended && (
              <button onClick={() => change({ buriedUntil: buried ? undefined : tomorrow() })}>
                <CalendarClock size={15} />
                {buried ? 'Unbury' : 'Bury until tomorrow'}
              </button>
            )}
            <button onClick={() => change({ suspended: !card.suspended, buriedUntil: undefined })}>
              {card.suspended ? <Play size={15} /> : <Pause size={15} />}
              {card.suspended ? 'Resume' : 'Suspend'}
            </button>
            <button className="danger-text" onClick={() => onDelete(card)}>
              <Trash2 size={15} />
              Delete
            </button>
          </div>
        </div>
      )}
    </article>
  )
}
