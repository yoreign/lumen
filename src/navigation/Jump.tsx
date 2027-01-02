import { useLayoutEffect, useRef } from 'react'
import {
  ArrowRight,
  Compass,
  FileText,
  Feather,
  Inbox,
  FlaskConical,
  Layers,
  LayoutDashboard,
  LibraryBig,
  Lightbulb,
  Moon,
  PanelsTopLeft,
  Timer,
  Waypoints,
  Map as MapIcon,
  X,
  SquareArrowOutUpRight,
} from 'lucide-react'
import { useWorkspace } from '../context'
import { jot } from '../zettel/roles'
import './jump.css'

const places = [
  ['d', 'Desk', 'desk', LayoutDashboard],
  ['m', 'Connections', 'atlas', Waypoints],
  ['f', 'Flow', 'flow', Moon],
  ['s', 'Studio', 'studio', PanelsTopLeft],
  ['l', 'Library', 'library', LibraryBig],
  ['n', 'All notes', 'notes', FileText],
  ['c', 'Flashcards', 'cards', Layers],
  ['u', 'Discover', 'discover', Lightbulb],
  ['t', 'Study guide', 'tour', Compass],
  ['p', 'Compare', 'compare', FlaskConical],
  ['b', 'Focus timer', 'timer', Timer],
  ['o', 'Last capture', 'recent', SquareArrowOutUpRight],
  ['j', 'Jot a thought', 'jot', Feather],
  ['i', 'Inbox', 'inbox', Inbox],
  ['a', 'Maps', 'maps', MapIcon],
] as const

// The picker mounts immediately so a fast second key is just as reliable
// on a cold start. Delay only its paint to avoid flashing during a chord.
export default function Jump({ recent }: { recent: () => void }) {
  const { go, visitLibrary, show, page } = useWorkspace()
  const root = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = root.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  function choose(place: (typeof places)[number][2]) {
    if (place === 'timer') show({ kind: 'timer' })
    else if (place === 'jot') show(jot())
    else if (place === 'inbox') go('notes', 'inbox:')
    else if (place === 'library') visitLibrary()
    else if (place === 'recent') {
      show(null)
      recent()
    } else go(place)
  }
  return (
    <dialog
      className="jump"
      ref={root}
      aria-labelledby="jump-title"
      aria-describedby="jump-info"
      onCancel={(e) => {
        e.preventDefault()
        show(null)
      }}
      onClick={(e) => {
        if (e.target === root.current) show(null)
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.altKey || e.nativeEvent.isComposing) return
        const k = e.key.toLowerCase()
        if (e.ctrlKey || e.metaKey) {
          if (k === 'k') {
            e.preventDefault()
            show({ kind: 'search' })
          }
          return
        }
        if (e.repeat && k !== 'tab') {
          e.preventDefault()
          return
        }
        const dest = places.find(([key]) => key === k)
        if (dest) {
          e.preventDefault()
          choose(dest[2])
        }
        if (k === '?') {
          e.preventDefault()
          show({ kind: 'help' })
        }
        if (k === 'g') {
          e.preventDefault()
          show(null)
        }
      }}
    >
      <div className="jump-wrap">
        <div className="between">
          <h2 className="row" id="jump-title">
            <kbd>G</kbd>
            <ArrowRight size={15} /> Go to
          </h2>
          <button
            className="icon-btn"
            title="Close (Esc)"
            aria-label="Close go to menu"
            onClick={() => show(null)}
          >
            <X size={18} />
          </button>
        </div>
        <p className="muted" id="jump-info">
          Press a letter or choose a destination.
        </p>
        <div className="jump-places">
          {places.map(([key, label, dest, Icon], index) => (
            <button
              className={'jump-place ' + (index < 4 ? 'jump-mode jump-' + dest : '')}
              key={dest}
              aria-current={page === dest ? 'page' : undefined}
              aria-keyshortcuts={key}
              onClick={() => choose(dest)}
            >
              <Icon size={index < 4 ? 19 : 16} aria-hidden />
              {label}
              <kbd>{key.toUpperCase()}</kbd>
            </button>
          ))}
        </div>
        <div className="jump-foot between">
          <button onClick={() => show({ kind: 'help' })}>
            <kbd>?</kbd> All shortcuts
          </button>
          <button onClick={() => show({ kind: 'search' })}>
            Search <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </dialog>
  )
}
