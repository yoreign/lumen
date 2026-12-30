import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  CalendarDays,
  Layers,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { dueCards, isDue, nextDue, reviewQueue } from './scheduler'
import { DEFAULT_DAILY_NEW, introducedToday, planDue } from './daily'
import { recentReviews, type RecentReviews } from './statistics'
import { delayWindow, gradesThrough, recallByDelay } from './delays'
import { useClock, useMotions } from './shared'
import CardRow from './CardRow'
import DeckTile from './DeckTile'
import Insights from './Insights'
import ShortReview from './ShortReview'
import Transfer from './Transfer'
import type { Flashcard, FlashcardsProps, ReviewBatch } from './types'
import './browser.css'

const tabs = ['Decks', 'Flashcards', 'Insights'] as const
const states = [
  'All flashcards',
  'Due now',
  'New',
  'Learning',
  'Review',
  'Missed today',
  'Repeated misses',
  'Delayed misses',
  'Flagged',
  'With images',
  'Buried',
  'Suspended',
] as const
type Tab = (typeof tabs)[number]
type Filter = (typeof states)[number]
const pageSize = 40

// Only the history entry that launched a review or reference can reclaim
// these filters. Keep searches and reading positions out of storage.
type View = {
  key: unknown
  tab: Tab
  search: string
  filter: Filter
  deck: string
  page: number
  visibleDecks: number
  expanded: string
  scroll: number
}
// Grading changes cards and logs. A detour can also edit notes or advance
// book positions. Replacing the library changes all of these collections.
const previousViews = new WeakMap<object, View>()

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
  const { cards, logs, active, dailyNew = DEFAULT_DAILY_NEW, onEdit, onImport } = props
  const now = useClock()
  const [view] = useState(() => {
    const previous = previousViews.get(props.notes) ?? previousViews.get(props.books)
    return previous?.key === window.history.state?.key ? previous : undefined
  })
  const [tab, setTab] = useState<Tab>(view?.tab ?? 'Decks')
  const [search, setSearch] = useState(view?.search ?? '')
  const [filter, setFilter] = useState<Filter>(view?.filter ?? 'All flashcards')
  const [deck, setDeck] = useState(view?.deck ?? '')
  const [page, setPage] = useState(view?.page ?? 0)
  const [visibleDecks, setVisibleDecks] = useState(view?.visibleDecks ?? 12)
  const [transfer, setTransfer] = useState(false)
  const toggleTransfer = useRef<HTMLButtonElement>(null)
  const [short, setShort] = useState(false)
  const toggleShort = useRef<HTMLButtonElement>(null)
  const shortForm = useRef<HTMLFormElement>(null)
  const [expanded, setExpanded] = useState(view?.expanded ?? '')
  const container = useRef<HTMLDivElement>(null)
  const searchBox = useRef<HTMLInputElement>(null)
  const editedRow = useRef<{ id: string; position: number } | null>(null)
  const start = new Date(now).setHours(0, 0, 0, 0)
  // Build the history only on its views. A clock tick or search keystroke
  // should not rescan a large library. A restored clock can also move back.
  const needHistory =
    tab === 'Insights' ||
    filter === 'Delayed misses' ||
    filter === 'Missed today' ||
    filter === 'Repeated misses' ||
    !cards.length
  const windowed = useMemo(() => delayWindow(needHistory ? logs : [], start), [needHistory, logs, start])
  const count = gradesThrough(windowed.entries, now)
  const history = useMemo(() => {
    const { entries } = windowed
    return recentReviews(count === entries.length ? entries : entries.slice(0, count), start)
  }, [windowed, count, start])
  const delays = useMemo(() => recallByDelay(windowed, count), [windowed, count])
  const introduced = useMemo(() => introducedToday(logs, start), [logs, start])
  const noteTitles = useMemo(
    () => new Map(props.notes.map((note) => [note.id, note.title])),
    [props.notes],
  )
  const groups = useMemo(() => {
    const result = new Map<string, Flashcard[]>()
    for (const card of cards) {
      if (!result.has(card.deck)) result.set(card.deck, [])
      result.get(card.deck)!.push(card)
    }
    return result
  }, [cards])
  const selectedDeck = groups.has(deck) ? deck : ''
  const deckFilter = tab === 'Flashcards' ? selectedDeck : ''
  const query = search.trim().toLowerCase()
  const byRecency = useMemo(() => {
    if (tab !== 'Flashcards') return cards
    if (filter === 'Delayed misses') {
      return cards
        .filter((card) => delays.misses.has(card.id))
        .sort((a, b) => delays.misses.get(b.id)!.at - delays.misses.get(a.id)!.at)
    }
    return [...cards].sort((a, b) => b.created - a.created)
  }, [cards, tab, filter, delays])
  const results =
    tab === 'Flashcards'
      ? byRecency.filter(
          (card) =>
            (!deckFilter || card.deck === deckFilter) &&
            matches(card, filter, now, history) &&
            (!query ||
              [
                card.front,
                card.back,
                card.deck,
                card.noteId && noteTitles.get(card.noteId),
                card.source?.quote,
                card.figure?.cue,
                card.figure?.description,
              ].some((value) => value?.toLowerCase().includes(query))),
        )
      : cards
  const allDue = dueCards(results, now)
  const plan = planDue(allDue, introduced, dailyNew)
  const due = plan.cards
  const available = reviewQueue(results, { practice: true }, now)
  const upcoming =
    tab === 'Decks' && !allDue.length
      ? results.filter((card) => !card.suspended).sort((a, b) => nextDue(a) - nextDue(b))
      : []
  const pages = Math.max(1, Math.ceil(results.length / pageSize))
  const currentPage = Math.min(page, pages - 1)
  const rows =
    tab === 'Decks'
      ? (allDue.length ? allDue : upcoming).slice(0, 5)
      : results.slice(currentPage * pageSize, (currentPage + 1) * pageSize)

  useLayoutEffect(() => {
    previousViews.delete(props.notes)
    previousViews.delete(props.books)
    if (!view) return
    const main = container.current?.closest('main')
    if (main) main.scrollTop = view.scroll
    container.current
      ?.querySelector<HTMLButtonElement>('.lc-prompt[aria-expanded="true"]')
      ?.focus({ preventScroll: true })
  }, [view])

  function leaving<T>(action: (arg: T) => void) {
    return (arg: T) => {
      const saved = {
        key: window.history.state?.key,
        tab,
        search,
        filter,
        deck: deckFilter,
        page: currentPage,
        visibleDecks,
        expanded,
        scroll: container.current?.closest('main')?.scrollTop ?? 0,
      }
      previousViews.set(props.notes, saved)
      previousViews.set(props.books, saved)
      action(arg)
    }
  }
  const onReview = leaving(props.onReview)

  function resetList() {
    setPage(0)
    setExpanded('')
  }

  function navigate(nextTab: Tab, nextDeck = '', nextFilter: Filter = 'All flashcards') {
    resetList()
    setShort(false)
    setSearch('')
    setTab(nextTab)
    setDeck(nextDeck)
    setFilter(nextFilter)
  }

  const focusMiss = useRef(false)
  useLayoutEffect(() => {
    if (focusMiss.current && tab === 'Flashcards') {
      focusMiss.current = false
      focusEntry(1)
    }
  }, [tab])
  const insights = (
    <Insights
      cards={cards}
      history={history}
      delays={delays}
      now={now}
      showMisses={(status) => {
        focusMiss.current = true
        navigate('Flashcards', '', status)
      }}
    />
  )

  function startSession(practice = !due.length, batch?: ReviewBatch, includeReserve = false) {
    if (!available.length) return
    const filtered = tab === 'Flashcards' && (query || filter !== 'All flashcards')
    onReview({
      practice,
      allDue: includeReserve || undefined,
      deck: (batch ? selectedDeck : deckFilter) || undefined,
      ids: filtered ? results.map((card) => card.id) : undefined,
      batch,
    })
  }

  function entries(selector: string) {
    return Array.from(container.current?.querySelectorAll<HTMLButtonElement>(selector) ?? [])
  }

  function focusedIndex(items: HTMLButtonElement[]) {
    const focus = document.activeElement
    const owner = focus?.closest('.lc-card-row, .lc-deck')
    return items.findIndex((item) => item === focus || owner?.contains(item))
  }

  function focusEntry(step: number) {
    const items = entries('[data-lc-entry]')
    const current = focusedIndex(items)
    const index = Math.max(0, Math.min(items.length - 1, current + step))
    items[index]?.focus()
  }

  function editRow(index: number) {
    const card = rows[index]
    editedRow.current = { id: card.id, position: currentPage * pageSize + index }
    onEdit(card)
  }

  useLayoutEffect(() => {
    const edited = editedRow.current
    if (!active || !edited) return
    editedRow.current = null
    // An edit can remove this match, even the only row on the last page.
    const same = rows.findIndex((card) => card.id === edited.id)
    const nearest = Math.min(edited.position - currentPage * pageSize, rows.length - 1)
    const target = entries('.lc-prompt')[same >= 0 ? same : nearest] ?? searchBox.current
    target?.focus()
  }, [active])

  function closeTransfer() {
    setTransfer(false)
    toggleTransfer.current?.focus()
  }

  function toggleShortReview() {
    setTransfer(false)
    setShort(!short)
    if (short) {
      if (tab !== 'Flashcards') setDeck('')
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
    else if (key === 'e') {
      const index = focusedIndex(entries('.lc-prompt'))
      if (index < 0) return false
      editRow(index)
    } else if (key === '/') {
      setTab('Flashcards')
      searchBox.current?.focus()
      searchBox.current?.select()
    } else if (key === 'k' || key === 'j') focusEntry(key === 'j' ? 1 : -1)
    else if (short && (key === 'enter' || key === ' ' || key === 'r')) shortForm.current?.requestSubmit()
    else if (key === 'enter')
      container.current?.querySelector<HTMLButtonElement>('[data-lc-entry]')?.click()
    else if (key === ' ' || key === 'r') startSession()
    else return false
    return true
  })

  const deckPicker = (short || tab === 'Flashcards') && (
    <select
      aria-label={tab === 'Flashcards' ? 'Filter by deck' : 'Deck'}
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
              aria-label="Import or export flashcards"
              title="Import or export flashcards"
              aria-expanded={transfer}
              aria-controls={transfer ? 'lc-transfer' : undefined}
              onClick={() => {
                setShort(false)
                if (tab !== 'Flashcards') setDeck('')
                setTransfer(!transfer)
              }}
            >
              <ArrowRightLeft size={18} />
            </button>
          )}
          <button
            className="btn"
            title="Create flashcard (A)"
            onClick={() => onEdit({ deck: deckFilter || undefined })}
          >
            <Plus size={16} />
            Create flashcard
          </button>
          {available.length > 0 && (
            <button className="btn primary" aria-keyshortcuts="R" onClick={() => startSession()}>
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
        <div className="stack">
          <div className="panel empty-state">
            <Layers size={33} />
            <h2>Start a deck</h2>
            <p>
              Create a flashcard here or select a passage in a book. Ask a question you can answer
              without looking at the text.
            </p>
          </div>
          {logs.length > 0 && insights}
        </div>
      ) : (
        <>
          <div className="between lc-browse-tools">
            <nav className="mode-switch" aria-label="Flashcard views">
              {tabs.map((name) => (
                <button key={name} aria-pressed={name === tab} onClick={() => navigate(name)}>
                  {name === 'Flashcards' ? 'Browse flashcards' : name}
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
                  aria-label="Search flashcards"
                  placeholder="Search flashcards"
                  value={search}
                  onChange={(e) => {
                    resetList()
                    setTab('Flashcards')
                    setSearch(e.target.value)
                  }}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return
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

          {tab === 'Flashcards' && (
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
                {results.length} {results.length === 1 ? 'flashcard' : 'flashcards'}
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
          {filter === 'Delayed misses' && (
            <p className="lc-repeat-hint">
              Marked Again in the last 30 days, at least 24 hours after the previous grade. Open a
              question to check its source or edit it.
            </p>
          )}
          {plan.reserve > 0 && !short && (
            <section className="lc-daily" aria-label="Daily plan">
              <CalendarDays size={17} aria-hidden="true" />
              <div>
                <strong>
                  {plan.reviews} {plan.reviews === 1 ? 'review' : 'reviews'} ·{' '}
                  {dailyNew === 0 ? 'New flashcards paused' : plan.newCards + ' new in plan'}
                </strong>
                <span>
                  {dailyNew !== 0 && (
                    <>
                      {introduced} introduced today · Limit {dailyNew} ·{' '}
                    </>
                  )}
                  <span className="lc-reserve">{plan.reserve.toLocaleString()} in reserve</span>
                </span>
              </div>
              <button
                className="inline-action"
                onClick={() => startSession(false, undefined, true)}
                title="Include all new flashcards in this selection, beyond today's limit."
              >
                All due {allDue.length.toLocaleString()} <ArrowRight size={15} />
              </button>
            </section>
          )}
          {short && (
            <ShortReview
              formRef={shortForm}
              due={
                tab !== 'Flashcards' && selectedDeck
                  ? allDue.filter((card) => card.deck === selectedDeck)
                  : allDue
              }
              introduced={introduced}
              dailyNew={dailyNew}
              deckPicker={tab === 'Flashcards' ? undefined : deckPicker}
              onClose={toggleShortReview}
              onStart={(batch, includeReserve) => startSession(false, batch, includeReserve)}
            />
          )}
          {tab === 'Insights' ? (
            insights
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
                        introduced={introduced}
                        dailyNew={dailyNew}
                        open={() => navigate('Flashcards', name)}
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
                    <h2>{plan.reserve ? 'Ready to study' : allDue.length ? 'Due now' : 'Coming up'}</h2>
                    <button
                      className="inline-action"
                      onClick={() =>
                        navigate('Flashcards', '', allDue.length ? 'Due now' : 'All flashcards')
                      }
                    >
                      View all <ArrowRight size={15} />
                    </button>
                  </div>
                </>
              )}
              {rows.length ? (
                <div className="panel lc-rows">
                  {rows.map((card, index) => (
                    <CardRow
                      {...props}
                      onEdit={() => editRow(index)}
                      openNote={leaving(props.openNote)}
                      openSource={leaving(props.openSource)}
                      onReview={onReview}
                      extra={!card.schedule && !plan.newCards && !!plan.reserve}
                      key={card.id}
                      card={card}
                      delayedMiss={filter === 'Delayed misses' ? delays.misses.get(card.id) : undefined}
                      expanded={expanded === card.id}
                      toggle={() => setExpanded(expanded === card.id ? '' : card.id)}
                      now={now}
                    />
                  ))}
                </div>
              ) : (
                <div className="panel empty-state">
                  <h3>{tab === 'Decks' ? 'No active flashcards' : 'No matches'}</h3>
                  <button className="inline-action" onClick={() => navigate('Flashcards')}>
                    See all flashcards <ArrowRight size={15} />
                  </button>
                </div>
              )}

              {tab === 'Flashcards' && pages > 1 && (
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
