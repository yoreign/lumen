import { useState } from 'react'
import { ArrowRight, BookOpen, Lightbulb, Search, X } from 'lucide-react'
import { useWorkspace, type Page } from '../context'
import { modifierKey } from '../utils'

type Section = { name: string; keys: [string, string, ...string[]][] }
const save = modifierKey + ' + Enter'
const navigation: Section = {
  name: 'Navigation',
  keys: [
    ['Go to a workspace or action', 'G'],
    ['Search everything', modifierKey + ' + K'],
    [
      'Filter by type in search',
      'note:',
      'card:',
      'book:',
      'bookmark:',
      'highlight:',
      'board:',
      'map:',
      '>',
    ],
    ['More actions on a result', 'Shift + Enter'],
    ['Next or previous page of results', 'Page Down', 'Page Up'],
    ['Search inside books from search', save],
    ['Desk', 'G D'],
    ['Connections', 'G M'],
    ['Maps', 'G A'],
    ['Individual Flow', 'G F'],
    ['Studio', 'G S'],
    ['Library', 'G L'],
    ['All notes', 'G N'],
    ['Jot a fleeting note', 'G J'],
    ['Open your inbox', 'G I'],
    ['Flashcards', 'G C'],
    ['Discover connections', 'G U'],
    ['Study guide', 'G T'],
    ['Personal comparison', 'G P'],
    ['Open focus timer', 'G B'],
    ['Open last note or practice last flashcard', 'G O'],
    ['Keyboard shortcuts', '?'],
  ],
}
const reading: Section[] = [
  {
    name: 'Read and mark',
    keys: [
      ['Previous / next page or section', 'h / l', '← / →'],
      ['Scroll down / up', 'j / k'],
      ['Select and move', 's', '↑ / ↓'],
      ['Extend the selection', 'Shift + ↑ / ↓'],
      ['Highlight and save a reference entry', 'Shift + H'],
      ['Underline', 'u'],
      ['Join passages', '+'],
      ['Hide highlights, then reveal', 'r', 'Space'],
    ],
  },
  {
    name: 'Notes and navigation',
    keys: [
      ['Add or edit a margin comment', 'm'],
      ['Open the reference entry editor', 'n'],
      ['Cite in an existing main note', 'Shift + L'],
      ['Find text', 'f', '/'],
      ['Bookmark / list bookmarks', 'b', 'Shift + B'],
      ['Focus mode', 'z'],
      ['Library', 'g l'],
      ['Dismiss or go back', 'Esc'],
    ],
  },
]
const moreReading: Section = {
  name: 'More reading shortcuts',
  keys: [
    ['Display settings', 'a'],
    ['Jump to bookmark', '1–9'],
    ['Back or forward after a jump', ',', '.'],
    ['Create a main note from a selection', 'x'],
    ['Create a flashcard', 'c'],
    ['Save a margin comment', save],
    ['Save a comment and create a flashcard', modifierKey + ' + Shift + Enter'],
    ['Linked notes on this page', 'Shift + N'],
    ['Study selection in Flow', 'Shift + F'],
    ['Send selection to Studio', 'p'],
    ['Page down / up', 'Space', 'Shift + Space'],
    ['Capture a diagram', 'i'],
    ['Read PDF text in the crop', 'i then t'],
    ['Resume reading at a citation', 'Shift + R'],
  ],
}

const shortcuts: Record<Page, Section> = {
  desk: {
    name: 'Desk',
    keys: [
      ['Start the daily review', 'Space', 'R'],
      ['Set the daily plan', 'D'],
      ['One-day recall check', 'Q'],
      ['Search the workspace', '/'],
    ],
  },
  reader: {
    name: 'Reading',
    keys: [...reading.flatMap((s) => s.keys), ...moreReading.keys],
  },
  library: {
    name: 'Library',
    keys: [
      ['Move between books', 'J / K'],
      ['Search the library and focus a result', '/', '↓'],
      ['Read selected book', 'Enter'],
      ['Recall this book before reading', 'Q'],
      ['Open reference note', 'B'],
      ['Open or close Highlights', 'H'],
      ['Move between highlights', 'J / K'],
      ['Check highlighted source', 'Enter'],
      ['Use a highlight in a main note or flashcard', 'N', 'C'],
      ['Cite highlight in an existing main note', 'L'],
      ['Pin highlight to Studio', 'P'],
      ['Study highlight in Flow', 'Shift + F'],
      ['Import books', 'I'],
      ['Edit selected book', 'E'],
      ['Pin to Desk', 'P'],
      ['New shelf or edit current shelf', 'S', 'Shift + S'],
      ['Review or practice filtered books', 'R', 'Shift + R'],
    ],
  },
  notes: {
    name: 'Notes',
    keys: [
      ['Move between notes', 'J / K'],
      ['Search notes', '/'],
      ['Edit note', 'E'],
      ['Make a flashcard from this note', 'C'],
      ['One-day recall check', 'Q'],
      ['Develop a capture or extract a linked idea', 'X'],
      ['File a capture or return it to the inbox', 'F'],
      ['Develop and file the original', modifierKey + ' + Shift + Enter'],
      ['Link an existing note', 'L'],
      ['Discover connections', 'U'],
      ['Send note to Studio', 'P'],
      ['Add to map', 'T'],
      ['Review topic or practice it without scheduling', 'R', 'Shift + R'],
      ['Link to a note while writing', '[['],
    ],
  },
  atlas: {
    name: 'Connections',
    keys: [
      ['Find a note', '/'],
      ['Move between ideas', 'J / K', 'Arrows'],
      ['Follow connected ideas', 'Shift + Arrows'],
      ['Open selected note', 'Enter'],
      ['Zoom or fit map', '+ / −', '0'],
      ['Create a linked branch', 'B'],
      ['Connect selected note', 'L'],
      ['Describe a link', 'Y'],
      ['Explain a connection', 'X'],
      ['Discover connections', 'U'],
      ['Send note to Studio', 'P'],
      ['Add to map', 'T'],
      ['Recall the map', 'Q'],
      ['Create diagram flashcard', 'I'],
      ['Create flashcard from main note', 'C'],
    ],
  },
  maps: {
    name: 'Maps',
    keys: [
      ['Search the index or add notes to a map', '/'],
      ['Select an entry', 'J / K'],
      ['Open selected note or map', 'Enter'],
      ['Change order or nesting', 'Shift + Arrows'],
      ['Edit the reason for a step', 'Y'],
      ['Continue a thought or write a branch', 'B'],
      ['Read links and backlinks', 'L'],
      ['Choose a link or follow it', '← / →', 'Enter'],
      ['Add the outside note shown in Links', 'Shift + Enter'],
      ['Find links inside or beyond this map', 'U'],
      ['View the outline or diagram', 'V'],
      ['Make a flashcard from this note', 'C'],
      ['Review map or practice without scheduling', 'R', 'Shift + R'],
      ['Think in Flow', 'F'],
      ['Write in Studio', 'W'],
      ['Close links or return to the index', 'Esc'],
    ],
  },
  bridge: {
    name: 'Thinking in Flow',
    keys: [
      ['Change pair', 'J / K'],
      ['Focus your explanation or continue after saving', 'Space'],
      ['Compare notes or keep an explanation', save],
      ['Write in Studio', 'W'],
      ['Return to map', 'Esc'],
    ],
  },
  flow: {
    name: 'Flow',
    keys: [
      ['Choose a starting note', 'J / K'],
      ['Start or hide the source', 'Space'],
      ['Advance while writing', save],
      ['Find related main notes at Connect', 'U'],
      ['Previous step outside an editor', '←'],
    ],
  },
  studio: {
    name: 'Studio',
    keys: [
      ['Collect material or add notes to the outline', '/'],
      ['Switch between outline and evidence', 'V'],
      ['Move between items', 'J / K'],
      ['Change column or order', 'Shift + ← / →', 'Shift + ↑ / ↓'],
      ['Hide or reveal sources', 'Space'],
      ['Write your synthesis', 'W'],
      ['Reveal or save from the editor', save],
    ],
  },
  cards: {
    name: 'Flashcards',
    keys: [
      ['Add a flashcard', 'A'],
      ['Search flashcards', '/'],
      ['Move through results', 'J / K'],
      ['Open a deck or toggle flashcard details', 'Enter'],
      ['Edit focused flashcard', 'E'],
      ['Short review', 'S'],
      ['Review matching due flashcards', 'R', 'Space'],
    ],
  },
  review: {
    name: 'Review',
    keys: [
      ['Reveal or rate Good', 'Space', 'Enter'],
      ['Again, Hard, Good, Easy', '1', '2', '3', '4'],
      ['Type answer or compare text after reveal', 'T'],
      ['Edit flashcard', 'E'],
      ['Enlarge or fit a flashcard image', 'I'],
      ['Bury or flag', 'B', 'F'],
      ['Undo last grade', 'Z'],
      ['End session', 'Esc'],
    ],
  },
  discover: {
    name: 'Discover',
    keys: [
      ['Compare previous or next', 'K / J'],
      ['Search current list', '/'],
      ['Reverse link direction', 'D'],
      ['Link notes or undo', 'L', 'Z'],
      ['Describe new link', 'Y'],
      ['Explain in a note', 'X'],
    ],
  },
  compare: {
    name: 'Personal comparison',
    keys: [
      ['Continue', save],
      ['Leave writing or return to overview', 'Esc'],
    ],
  },
  tour: {
    name: 'Study guide',
    keys: [
      ['Try Desk, Connections, Flow or Studio', '1', '2', '3', '4'],
      ['Return to the study guide', 'G T'],
    ],
  },
}
const writing: Section = {
  name: 'Note and flashcard editors',
  keys: [
    ['New main note outside reader or review', 'N'],
    ['New flashcard outside reader or review', 'A'],
    ['Insert an equation', 'Alt + ='],
    ['Save note or flashcard', save],
    ['Keep draft in this tab', 'Esc'],
  ],
}

const bookRecall: Section = {
  name: 'Book recall',
  keys: [
    ['Compare with saved material', save],
    ['Search this book’s notes and highlights', '/'],
    ['Focus the first match', '↓'],
    ['Next or previous reference', 'J / K'],
    ['Check the original passage', 'Enter'],
    ['Revise in a note', 'N'],
    ['Clear the search or go back', 'Esc'],
  ],
}

function KeyList({ section, heading }: { section: Section; heading?: boolean }) {
  return (
    <section className="key-help">
      {heading && <h3>{section.name}</h3>}
      {section.keys.map(([desc, ...binding]) => (
        <div key={desc} className="between">
          <span>{desc}</span>
          <span className="row">
            {binding.map((k) => (
              <kbd key={k}>{/^[A-Z]([ /]+[A-Z])*$/.test(k) ? k.toLowerCase() : k}</kbd>
            ))}
          </span>
        </div>
      ))}
    </section>
  )
}

export default function KeyGuide() {
  const { page, id, show } = useWorkspace()
  const [query, setQuery] = useState('')
  const [all, setAll] = useState(false)
  const current = page === 'library' && id.startsWith('recall:') ? bookRecall : shortcuts[page]
  const term = query.trim().toLowerCase()
  const compact = (v: string) => v.toLowerCase().replace(/\s*\+\s*/g, '+')
  const sections = [
    current,
    navigation,
    writing,
    ...[...Object.values(shortcuts), bookRecall].filter((s) => s !== current),
  ]
  const matches = sections
    .map(({ name, keys }) => ({
      name,
      keys: keys.filter(([label, ...bindings]) => {
        if (!term) return true
        if (term === '+') return bindings.includes('+')
        if (term.length === 1) return bindings.some((k) => k.toLowerCase().split(/\s+/).includes(term))
        return compact([name, label, ...bindings].join(' ')).includes(compact(term))
      }),
    }))
    .filter((s) => s.keys.length)
  const brief = page === 'reader' && !term && !all
  const visible = term || all ? matches : matches.slice(0, 1)
  return (
    <div
      className="stack keyboard-help"
      onKeyDown={(e) => {
        if (
          e.key === '?' &&
          !query &&
          !e.nativeEvent.isComposing &&
          !e.altKey &&
          !e.ctrlKey &&
          !e.metaKey
        ) {
          e.preventDefault()
          if (!e.repeat) show(null)
        }
      }}
    >
      <h2>Keyboard shortcuts</h2>
      <p className="muted">
        {page === 'reader' ? (
          <>Use lowercase letters unless Shift is shown. Shortcuts pause while you type.</>
        ) : (
          <>
            Press <kbd>g</kbd> to see destinations, then tap a letter. Shortcuts pause while you type.
          </>
        )}
      </p>
      <label className="shortcut-search">
        <Search size={16} />
        <input
          aria-label="Find a shortcut"
          placeholder="Search all shortcuts…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button className="icon-btn" aria-label="Clear shortcut search" onClick={() => setQuery('')}>
            <X size={14} />
          </button>
        )}
      </label>
      {!term && (
        <div className="shortcut-tabs row" role="group" aria-label="Show shortcuts">
          <button aria-pressed={!all} onClick={() => setAll(false)}>
            {current.name}
          </button>
          <button aria-pressed={all} onClick={() => setAll(true)}>
            All shortcuts
          </button>
        </div>
      )}
      {!!term && (
        <small role="status" className="muted">
          {visible.length
            ? visible.reduce((n, s) => n + s.keys.length, 0) + ' matching actions'
            : 'No match. Try “flashcard”, “zoom” or a single key.'}
        </small>
      )}
      {brief ? (
        <div className="reader-cheatsheet">
          {reading.map((section) => (
            <KeyList key={section.name} section={section} heading />
          ))}
          <details>
            <summary>{moreReading.name}</summary>
            <KeyList section={moreReading} />
          </details>
        </div>
      ) : (
        visible.map((section) => (
          <KeyList key={section.name} section={section} heading={!!term || all} />
        ))
      )}
      <button className="inline-action" onClick={() => show({ kind: 'guide' })}>
        <BookOpen size={17} /> Ten-minute guide <ArrowRight size={15} />
      </button>
      <button className="inline-action" onClick={() => show({ kind: 'science' })}>
        <Lightbulb size={17} /> How Lumen supports learning <ArrowRight size={15} />
      </button>
    </div>
  )
}
