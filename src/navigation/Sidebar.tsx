import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import {
  BookOpenText,
  ChevronDown,
  Compass,
  Feather,
  Files,
  Home,
  Inbox,
  Keyboard,
  Layers,
  LibraryBig,
  Map as MapIcon,
  Moon,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  PanelsTopLeft,
  Plus,
  Settings2,
  Waypoints,
  X,
  type LucideIcon,
} from 'lucide-react'
import { getPalette, watchAppearance } from '../appearance'
import { color, tagsOf, useWorkspace, type Page } from '../context'
import { assetUrl } from '../edition'
import { TimerButton } from '../FocusClock'
import { pendingChecks } from '../lab/records'
import { inInbox } from '../zettel/roles'

type Destination = [page: Page, label: string, icon: LucideIcon, list?: string]
const groups: { heading: string; items: Destination[] }[] = [
  {
    heading: '',
    items: [
      ['desk', 'Desk', Home],
      ['library', 'Library', LibraryBig],
      ['notes', 'Inbox', Inbox, 'inbox:'],
    ],
  },
  {
    heading: 'Notes',
    items: [
      ['notes', 'All notes', Files, ''],
      ['notes', 'Main notes', NotebookPen, 'kind:main'],
      ['notes', 'Reference notes', BookOpenText, 'kind:reference'],
      ['notes', 'Fleeting notes', Feather, 'kind:fleeting'],
    ],
  },
  {
    heading: 'Study',
    items: [
      ['cards', 'Flashcards', Layers],
      ['atlas', 'Connections', Waypoints],
      ['maps', 'Maps', MapIcon],
      ['flow', 'Flow', Moon],
      ['studio', 'Studio', PanelsTopLeft],
    ],
  },
]

const parent: Partial<Record<Page, Page>> = {
  reader: 'library',
  review: 'cards',
  discover: 'atlas',
  bridge: 'maps',
  compare: 'tour',
}
const titles: Partial<Record<Page, string>> = {
  reader: 'Reader',
  review: 'Review flashcards',
  discover: 'Discover',
  bridge: 'Connection exercise',
  tour: 'Study guide',
  compare: 'Compare study modes',
}

const destinations = groups.flatMap((group) => group.items)
export function workspaceTitle(page: Page, list: string) {
  if (page === 'notes' && list.startsWith('tag:')) return list.slice(4) || 'All notes'
  const item = destinations.find(([p, , , target]) => p === page && (p !== 'notes' || target === list))
  return titles[page] ?? item?.[1] ?? 'Notes'
}

// Keyboard and assistive technology activation should land at the destination.
// Respect a view that has already focused its own input or opened a dialog.
export function focusDestination(event: MouseEvent, page: Page) {
  if (event.detail !== 0) return
  requestAnimationFrame(() => {
    const main = document.getElementById('main')
    if (document.activeElement === document.body && main?.classList.contains('view-' + page))
      main.focus({ preventScroll: true })
  })
}

type Props = { list: string; compact: boolean; toggle: () => void; drawer: boolean; close: () => void }

export function Sidebar({ list, compact, toggle, drawer, close }: Props) {
  const {
    page,
    data,
    go,
    visitLibrary,
    resumeBook,
    show,
    plan: { cards: due },
  } = useWorkspace()
  const rail = useRef<HTMLElement>(null)
  const panel = useRef<HTMLDialogElement>(null)
  const [expanded, expand] = useState(false)
  const palette = useSyncExternalStore(watchAppearance, getPalette)
  const pending = pendingChecks(data.comparison, Date.now())
  const inbox = useMemo(() => data.notes.filter(inInbox).length, [data.notes])
  const tags = useMemo(() => tagsOf(data.notes), [data.notes])
  const tag = list.startsWith('tag:') ? list.slice(4) : ''
  const selectedTag = tag && tags.find(([value]) => value === tag)
  const visibleTags = expanded ? tags : tags.slice(0, 7)
  // An active tag outside the first seven should still be findable.
  const extra = selectedTag && !visibleTags.includes(selectedTag) ? selectedTag : undefined
  const section = parent[page] ?? page
  const activeList = tag && (!selectedTag || (compact && !drawer)) ? '' : list
  const current = ([p, , , target]: Destination) =>
    p === section && (p !== 'notes' || target === activeList)

  useLayoutEffect(() => {
    if (!drawer) return
    const dialog = panel.current!
    dialog.showModal()
    dialog.querySelector<HTMLButtonElement>('.close-rail')?.focus()
    const media = matchMedia('(max-width: 900px)')
    const rotate = () => {
      if (!media.matches) close()
    }
    media.addEventListener('change', rotate)
    return () => {
      media.removeEventListener('change', rotate)
      dialog.close()
    }
  }, [drawer, close])
  useLayoutEffect(() => {
    document.title = workspaceTitle(page, list) + ' · Lumen'
    rail.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [page, list, drawer, compact, activeList])

  function dismiss() {
    // Close while mounted so the browser can restore focus to the opener.
    panel.current?.close()
    close()
  }
  function visit(event: MouseEvent, page: Page, id?: string) {
    dismiss()
    if (page === 'library') return focusDestination(event, visitLibrary())
    go(page, id)
    focusDestination(event, page)
  }
  const contents = (
    <aside id="sidebar" className="rail" aria-label="Sidebar" ref={rail}>
      <div className="brand-row between">
        <button className="brand" title="Go to Desk" onClick={(event) => visit(event, 'desk')}>
          <img
            src={assetUrl(palette === 'moonlight' ? '/moonlight.svg' : '/sun.svg')}
            width={31}
            height={31}
            alt=""
          />
          Lumen
        </button>
        {drawer ? (
          <button className="icon-btn close-rail" aria-label="Close navigation" onClick={dismiss}>
            <X size={21} />
          </button>
        ) : (
          <button
            className="icon-btn"
            onClick={toggle}
            title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!compact}
            aria-controls="workspace-navigation"
          >
            {compact ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
          </button>
        )}
      </div>
      <div className="rail-scroll">
        <nav aria-label="Workspace" id="workspace-navigation">
          {groups.map(({ heading, items }) => (
            <div className="rail-nav" key={heading}>
              {heading && <h2 className="eyebrow">{heading}</h2>}
              {items.map((item) => {
                const [p, label, Icon, target] = item
                const count = target === 'inbox:' ? inbox : p === 'cards' ? due.length : 0
                return (
                  <button
                    key={target ?? p}
                    onClick={(event) => visit(event, p, target)}
                    title={
                      p !== 'library'
                        ? label
                        : resumeBook
                          ? 'Resume ' + resumeBook
                          : 'Library · Show all books'
                    }
                    aria-current={current(item) ? 'page' : undefined}
                  >
                    <Icon size={18} />
                    <span className="rail-label">{label}</span>
                    {count > 0 && <span className="due-pill">{count}</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="rail-topics">
          <div className="between">
            <h2 className="eyebrow">Tags</h2>
            <button
              className="icon-btn"
              title="New main note with a tag"
              aria-label="New main note with tag"
              onClick={() => {
                dismiss()
                show({ kind: 'note', draft: { tags: [''] } })
              }}
            >
              <Plus size={16} />
            </button>
          </div>
          {tags.length === 0 && <p className="muted">Tag a note to group it here.</p>}
          {(extra ? [...visibleTags, extra] : visibleTags).map(([name, count]) => (
            <button
              key={name}
              aria-current={section === 'notes' && activeList === 'tag:' + name ? 'page' : undefined}
              onClick={(event) => visit(event, 'notes', 'tag:' + name)}
            >
              <i className="dot" style={{ background: color(name) }} />
              <span className="truncate">{name}</span>
              <span>{count}</span>
            </button>
          ))}
          {tags.length > 7 && (
            <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
              <ChevronDown size={15} />
              {expanded ? 'Fewer tags' : 'All tags'}
            </button>
          )}
        </div>
      </div>
      <div className="rail-foot rail-nav">
        <button
          onClick={(event) => visit(event, 'tour')}
          aria-current={section === 'tour' ? 'page' : undefined}
          title="Study guide (G T)"
        >
          <Compass size={18} /> <span className="rail-label">Study guide</span>
          {pending > 0 && (
            <span className="due-pill" title="Comparison checks available">
              {pending}
            </span>
          )}
        </button>
        <TimerButton mobile onOpen={dismiss} />
        <button
          className="rail-settings"
          title="Settings"
          onClick={() => {
            dismiss()
            show({ kind: 'settings' })
          }}
        >
          <Settings2 size={18} />
          <span className="rail-label">Settings</span>
        </button>
        <button
          className="rail-shortcuts"
          title="Keyboard shortcuts (?)"
          onClick={() => {
            dismiss()
            show({ kind: 'help' })
          }}
        >
          <Keyboard size={18} />
          <span className="rail-label">Shortcuts</span>
          <kbd aria-hidden="true">?</kbd>
        </button>
      </div>
    </aside>
  )
  return drawer ? (
    <dialog
      className="nav-drawer"
      ref={panel}
      aria-label="Navigation"
      onCancel={(event) => {
        event.preventDefault()
        dismiss()
      }}
      onClick={(event) => {
        if (event.target === panel.current) dismiss()
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {contents}
    </dialog>
  ) : (
    contents
  )
}
