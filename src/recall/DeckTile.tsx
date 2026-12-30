import type { CSSProperties } from 'react'
import { ArrowRight, Layers } from 'lucide-react'
import { color } from '../context'
import { dueCards, reviewQueue } from './scheduler'
import { planDue } from './daily'
import type { Flashcard, ReviewOptions } from './types'

/** Each deck has a stable line drawing and uses the same color as its topic. */
function LineArt({ name }: { name: string }) {
  const index = ['Memory', 'Systems', 'Attention'].indexOf(name)
  const shape = index >= 0 ? index : [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 3
  return (
    <svg
      className="lc-art"
      aria-hidden="true"
      viewBox="-61 -61 122 122"
      fill="none"
      stroke="currentColor"
      strokeWidth=".92"
    >
      {Array.from({ length: 24 }, (_, i) => {
        if (shape === 0)
          return <ellipse key={i} cy="-17" rx="17" ry="38" transform={'rotate(' + i * 15 + ')'} />
        if (shape === 1)
          return (
            <rect
              key={i}
              x="-36"
              y="-36"
              width="72"
              height="72"
              rx="11"
              transform={'rotate(' + i * 5 + ') scale(' + (1.19 - i * 0.033) + ')'}
            />
          )
        return (
          <ellipse
            key={i}
            cx={i * 2.2 - 25.3}
            rx="28"
            ry="48"
            transform={'rotate(' + (i * 2.8 - 30) + ')'}
          />
        )
      })}
    </svg>
  )
}

interface DeckTileProps {
  name: string
  cards: Flashcard[]
  now: number
  introduced: number
  dailyNew: number | null
  open: () => void
  review: (options: ReviewOptions) => void
}

export default function DeckTile({
  name,
  cards,
  now,
  open,
  review,
  introduced,
  dailyNew,
}: DeckTileProps) {
  const plan = planDue(dueCards(cards, now), introduced, dailyNew)
  const due = plan.cards.length
  const available = reviewQueue(cards, { practice: true }, now).length
  return (
    <article className="lc-deck panel" style={{ '--tone': color(name) } as CSSProperties}>
      <button className="lc-deck-open" data-lc-entry onClick={open} title={'Browse ' + name}>
        <span className="lc-deck-info">
          <span className="row">
            <Layers size={16} />
            {cards.length} {cards.length === 1 ? 'flashcard' : 'flashcards'}
          </span>
          <strong>{name}</strong>
        </span>
        <LineArt name={name} />
      </button>
      <div className="lc-deck-actions">
        <span>
          {due
            ? due + (plan.reserve ? ' ready' : ' due')
            : plan.reserve
              ? plan.reserve + ' new'
              : 'None due'}
        </span>
        {available > 0 && (
          <button className="inline-action" onClick={() => review({ deck: name, practice: true })}>
            Practice
          </button>
        )}
        {due > 0 && (
          <button className="inline-action" onClick={() => review({ deck: name })}>
            Review <ArrowRight size={15} />
          </button>
        )}
        {(!available || (!due && plan.reserve > 0)) && (
          <button className="inline-action" onClick={open}>
            Manage <ArrowRight size={15} />
          </button>
        )}
      </div>
    </article>
  )
}
