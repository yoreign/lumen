import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Layers,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { dueCards, isDue, nextDue, reviewQueue } from './scheduler'
import { recentReviews, type RecentReviews } from './statistics'
import { useClock, useMotions } from './shared'
import CardRow from './CardRow'
import DeckTile from './DeckTile'
import Insights from './Insights'
import ShortReview from './ShortReview'
import Transfer from './Transfer'
import type { Flashcard, FlashcardsProps, ReviewBatch } from './types'
import './browser.css'

const tabs = ['Decks', 'Cards', 'Insights'] as const
const states = [
  'All cards',
  'Due now',
  'New',
  'Learning',
  'Review',
  'Missed today',
  'Repeated misses',
  'Flagged',
  'With images',
  'Buried',
  'Suspended',
] as const
type Tab = (typeof tabs)[number]
type Filter = (typeof states)[number]
const pageSize = 40

function matches(card: Flashcard, filter: Filter, now: number, history: RecentReviews) {
  switch (filter) {
    case 'Due now':
      return isDue(card, now)
    case 'New':
      return !card.schedule
    case 'Learning':
      return card.schedule?.scheduleStatus === 'learning'
    case 'Review':
      return card.schedule?.scheduleStatus === 'review'
    case 'Flagged':
      return card.flagged
    case 'With images':
      return !!card.figure
    case 'Suspended':
      return card.suspended
    case 'Buried':
      return !!card.buriedUntil && card.buriedUntil > now
    case 'Missed today':
      return history.missedToday.has(card.id)
    case 'Repeated misses':
      return history.repeated.has(card.id)
    default:
      return true
  }
}

export default function Flashcards(props: FlashcardsProps) {
  const { cards, logs, active, onReview, onEdit, onImport } = props
  const now = useClock()
  const [tab, setTab] = useState<Tab>('Decks')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('All cards')
  const [deck, setDeck] = useState('')
  const [page, setPage] = useState(0)
  const [visibleDecks, setVisibleDecks] = useState(12)
  const [transfer, setTransfer] = useState(false)
  const toggleTransfer = useRef<HTMLButtonElement>(null)
  const [short, setShort] = useState(false)
  const toggleShort = useRef<HTMLButtonElement>(null)
  const shortForm = useRef<HTMLFormElement>(null)
  const [expanded, setExpanded] = useState('')
  const container = useRef<HTMLDivElement>(null)
  const searchBox = useRef<HTMLInputElement>(null)
  const start = new Date(now).setHours(0, 0, 0, 0)
  const history = useMemo(() => recentReviews(logs, start), [logs, start])
  const groups = useMemo(() => {
    const result = new Map<string, Flashcard[]>()
    for (const card of cards) {
      if (!result.has(card.deck)) result.set(card.deck, [])
      result.get(card.deck)!.push(card)
    }
    return result
  }, [cards])
  const selectedDeck = groups.has(deck) ? deck : ''
  const deckFilter = tab === 'Cards' ? selectedDeck : ''
  const query = search.trim().toLowerCase()
  const byRecency = useMemo(
    () => (tab === 'Cards' ? [...cards].sort((a, b) => b.created - a.created) : cards),
    [cards, tab],
  )
  const results =
    tab === 'Cards'
      ? byRecency.filter(
          (card) =>
            (!deckFilter || card.deck === deckFilter) &&
            matches(card, filter, now, history) &&
            (!query ||
              [card.front, card.back, card.deck, card.source?.quote, card.figure?.description].some(
                (value) => value?.toLowerCase().includes(query),
              )),
        )
      : cards
  const due = dueCards(results, now)
  const available = reviewQueue(results, { practice: true }, now)
  const upcoming =
    tab === 'Decks' && !due.length
      ? results.filter((card) => !card.suspended).sort((a, b) => nextDue(a) - nextDue(b))
      : []
  const pages = Math.max(1, Math.ceil(results.length / pageSize))
  const currentPage = Math.min(page, pages - 1)
  const rows =
    tab === 'Decks'
      ? (due.length ? due : upcoming).slice(0, 5)
      : results.slice(currentPage * pageSize, (currentPage + 1) * pageSize)

  function resetList() {
    setPage(0)
    setExpanded('')
  }

  function navigate(nextTab: Tab, nextDeck = '', nextFilter: Filter = 'All cards') {
    resetList()
    setShort(false)
    setSearch('')
    setTab(nextTab)
    setDeck(nextDeck)
    setFilter(nextFilter)
  }

  function startSession(practice = !due.length, batch?: ReviewBatch) {
    if (!available.length) return
    const filtered = tab === 'Cards' && (query || filter !== 'All cards')
    onReview({
      practice,
      deck: (batch ? selectedDeck : deckFilter) || undefined,
      ids: filtered ? results.map((card) => card.id) : undefined,
      batch,
    })
  }

  function focusEntry(step: number) {
    const entries = container.current?.querySelectorAll<HTMLButtonElement>('[data-lc-entry]')
    if (!entries?.length) return
    const current = Array.from(entries).findIndex((item) => item === document.activeElement)
    const index = Math.max(0, Math.min(entries.length - 1, current + step))
    entries[index].focus()
  }

  function closeTransfer() {
    setTransfer(false)
    toggleTransfer.current?.focus()
  }

  function toggleShortReview() {
    setTransfer(false)
    setShort(!short)
    if (short) {
      if (tab !== 'Cards') setDeck('')
      toggleShort.current?.focus()
    }
  }

  useLayoutEffect(() => {
    if (short) shortForm.current?.scrollIntoView({ block: 'nearest' })
  }, [short])

  useMotions(active, (key) => {
    if (key === 'escape' && transfer) closeTransfer()
    else if ((key === 's' && cards.length) || (key === 'escape' && short)) toggleShortReview()
    else if (key === 'a') onEdit({ deck: deckFilter || undefined })
    else if (key === '/') {
      setTab('Cards')
      searchBox.current?.focus()
      searchBox.current?.select()
    } else if (key === 'k' || key === 'j') focusEntry(key === 'j' ? 1 : -1)
    else if (short && (key === 'enter' || key === ' ')) shortForm.current?.requestSubmit()
    else if (key === 'enter')
      container.current?.querySelector<HTMLButtonElement>('[data-lc-entry]')?.click()
    else if (key === ' ') startSession()
    else return false
    return true
  })

  const deckPicker = (short || tab === 'Cards') && (
    <select
      aria-label={tab === 'Cards' ? 'Filter by deck' : 'Deck'}
      value={selectedDeck}
      onChange={(e) => {
        resetList()
        setDeck(e.target.value)
      }}
    >
      <option value="">All decks</option>
      {[...groups.keys()].map((name) => (
        <option value={name} key={name}>
          {name}
        </option>
      ))}
    </select>
  )

  return (
    <div ref={container} className="page lc-browser">
      <header className="between page-head">
        <h1>Flashcards</h1>
        <div className="row">
          {onImport && (
            <button
              className="icon-btn lc-import-toggle"
              ref={toggleTransfer}
              aria-label="Import or export cards"
              title="Import or export cards"
              aria-expanded={transfer}
              aria-controls={transfer ? 'lc-transfer' : undefined}
              onClick={() => {
                setShort(false)
                if (tab !== 'Cards') setDeck('')
                setTransfer(!transfer)
              }}
            >
              <ArrowRightLeft size={18} />
            </button>
          )}
          <button
            className="btn"
            title="Add card (A)"
            onClick={() => onEdit({ deck: deckFilter || undefined })}
          >
            <Plus size={16} />
            Add card
          </button>
          {available.length > 0 && (
            <button className="btn primary" onClick={() => startSession()}>
              {due.length ? 'Review now' : 'Practice'} <span>{due.length || available.length}</span>
            </button>
          )}
        </div>
      </header>
      {transfer && onImport && (
        <Transfer
          cards={cards}
          selection={results}
          defaultDeck={deckFilter}
          onImport={(added) => {
            onImport(added)
            navigate('Decks')
            closeTransfer()
          }}
          onClose={closeTransfer}
        />
      )}
      {!cards.length ? (
        <div className="panel empty-state">
          <Layers size={33} />
          <h2>Start a deck</h2>
          <p>
            Add a card here or select a passage in a book. Ask a question you can answer without looking
            at the text.
          </p>
        </div>
      ) : (
        <>
          <div className="between lc-browse-tools">
            <nav className="mode-switch" aria-label="Flashcard views">
              {tabs.map((name) => (
                <button key={name} aria-pressed={name === tab} onClick={() => navigate(name)}>
                  {name}
                </button>
              ))}
            </nav>
            <div className="row lc-browse-actions">
              <button
                className="btn lc-short-toggle"
                ref={toggleShort}
                aria-keyshortcuts="S"
                aria-expanded={short}
                aria-controls={short ? 'lc-short-review' : undefined}
                onClick={toggleShortReview}
              >
                <SlidersHorizontal size={15} />
                Short review <kbd aria-hidden="true">S</kbd>
              </button>
              <div className="lc-search">
                <Search size={16} />
                <input
                  ref={searchBox}
                  aria-label="Search cards"
                  placeholder="Search cards"
                  value={search}
                  onChange={(e) => {
                    resetList()
                    setTab('Cards')
                    setSearch(e.target.value)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearch('')
                      resetList()
                      e.currentTarget.blur()
                    }
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      focusEntry(1)
                    }
                  }}
                />
                {search ? (
                  <button
                    aria-label="Clear search"
                    onClick={() => {
                      setSearch('')
                      resetList()
                      searchBox.current?.focus()
                    }}
                  >
                    <X size={16} />
                  </button>
                ) : (
                  <kbd aria-hidden="true">/</kbd>
                )}
              </div>
            </div>
          </div>

          {tab === 'Cards' && (
            <div className="lc-filters">
              {deckPicker}
              <select
                aria-label="Filter by status"
                value={filter}
                onChange={(e) => {
                  resetList()
                  setFilter(e.target.value as Filter)
                }}
              >
                {states.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <span className="muted" role="status">
                {results.length} {results.length === 1 ? 'card' : 'cards'}
              </span>
              {available.length > 0 && due.length > 0 && (
                <button className="inline-action" onClick={() => startSession(true)}>
                  Practice <ArrowRight size={15} />
                </button>
              )}
            </div>
          )}
          {filter === 'Repeated misses' && (
            <p className="lc-repeat-hint">
              At least two Again ratings in the last seven days. Try narrowing each question to one idea.
            </p>
          )}
          {short && (
            <ShortReview
              formRef={shortForm}
              due={
                tab !== 'Cards' && selectedDeck ? due.filter((card) => card.deck === selectedDeck) : due
              }
              deckPicker={tab === 'Cards' ? undefined : deckPicker}
              onClose={toggleShortReview}
              onStart={(batch) => startSession(false, batch)}
            />
          )}
          {tab === 'Insights' ? (
            <Insights
              cards={cards}
              history={history}
              now={now}
              showMisses={(status) => navigate('Cards', '', status)}
            />
          ) : (
            <>
              {tab === 'Decks' && (
                <>
                  <div className="lc-decks">
                    {[...groups].slice(0, visibleDecks).map(([name, items]) => (
                      <DeckTile
                        key={name}
                        name={name}
                        cards={items}
                        now={now}
                        open={() => navigate('Cards', name)}
                        review={onReview}
                      />
                    ))}
                  </div>
                  {groups.size > visibleDecks && (
                    <button
                      className="btn lc-more-decks"
                      onClick={() => setVisibleDecks(visibleDecks + 12)}
                    >
                      More decks ({groups.size - visibleDecks} left)
                    </button>
                  )}
                  <div className="between lc-list-heading">
                    <h2>{due.length ? 'Due now' : 'Coming up'}</h2>
                    <button
                      className="inline-action"
                      onClick={() => navigate('Cards', '', due.length ? 'Due now' : 'All cards')}
                    >
                      View all <ArrowRight size={15} />
                    </button>
                  </div>
                </>
              )}
              {rows.length ? (
                <div className="panel lc-rows">
                  {rows.map((card) => (
                    <CardRow
                      {...props}
                      key={card.id}
                      card={card}
                      expanded={expanded === card.id}
                      toggle={() => setExpanded(expanded === card.id ? '' : card.id)}
                      now={now}
                    />
                  ))}
                </div>
              ) : (
                <div className="panel empty-state">
                  <h3>{tab === 'Decks' ? 'No active cards' : 'No matches'}</h3>
                  <button className="inline-action" onClick={() => navigate('Cards')}>
                    See all cards <ArrowRight size={15} />
                  </button>
                </div>
              )}

              {tab === 'Cards' && pages > 1 && (
                <div className="lc-pagination">
                  <button
                    className="btn"
                    disabled={!currentPage}
                    onClick={() => {
                      setPage(currentPage - 1)
                      searchBox.current?.focus()
                    }}
                  >
                    <ArrowLeft size={15} />
                    Previous
                  </button>
                  <span>
                    {currentPage + 1} / {pages}
                  </span>
                  <button
                    className="btn"
                    disabled={currentPage + 1 >= pages}
                    onClick={() => {
                      setPage(currentPage + 1)
                      searchBox.current?.focus()
                    }}
                  >
                    Next <ArrowRight size={15} />
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
