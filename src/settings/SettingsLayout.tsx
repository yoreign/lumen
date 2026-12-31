import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleHelp, RefreshCw, CloudOff, HardDrive, LibraryBig, SlidersHorizontal } from 'lucide-react'
import { trial } from '../edition'
import './settings.css'

const sections = [
  ['general', 'General', SlidersHorizontal],
  ['backups', 'Backups', HardDrive],
  ['updates', 'Updates', RefreshCw],
  ['offline', 'Offline', CloudOff],
  ['examples', 'Examples', LibraryBig],
  ['help', 'Help', CircleHelp],
] as const
export type SettingsSection = (typeof sections)[number][0]
type Props = {
  initial?: SettingsSection
  children: Record<SettingsSection, ReactNode>
}

// The sections stay mounted while you navigate. Jumping to another section
// must not reset an in-progress backup, offline check or connection choice.
export function SettingsLayout({ initial, children }: Props) {
  const available = sections.filter(([id]) => children[id])
  const content = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState<SettingsSection>(initial ?? 'general')
  const pinned = useRef<number | null>(null)
  function jump(id: SettingsSection) {
    const container = content.current!
    const section = container.querySelector<HTMLElement>('#settings-' + id)
    if (!section) return
    section.focus({ preventScroll: true })
    container.scrollTop = section.offsetTop
    // Two sections near the bottom can share the same final scroll position.
    pinned.current = container.scrollTop
    setCurrent(id)
  }
  useEffect(() => {
    if (initial) jump(initial)
  }, [initial])
  function onScroll() {
    const container = content.current!
    const top = container.scrollTop
    if (pinned.current !== null && Math.abs(pinned.current - top) < 1) return
    pinned.current = null
    const items = [...container.children] as HTMLElement[]
    const atEnd = top > 0 && top + container.clientHeight >= container.scrollHeight - 1
    const section = atEnd ? items.at(-1) : items.findLast((item) => item.offsetTop <= top + 32)
    if (section) setCurrent(section.dataset.section as SettingsSection)
  }
  return (
    <div className="settings">
      <div className="settings-heading">
        <h2 data-initial-focus tabIndex={-1}>
          Settings
        </h2>
        <span>
          Lumen {import.meta.env.LUMEN_VERSION} · {trial ? 'Temporary trial' : 'Local library'}
        </span>
      </div>
      <nav className="settings-nav" aria-label="Settings sections">
        {available.map(([id, title, Icon]) => (
          <button
            key={id}
            aria-current={id === current ? 'location' : undefined}
            aria-controls={'settings-' + id}
            onClick={() => jump(id)}
          >
            <Icon size={17} aria-hidden />
            {title}
          </button>
        ))}
      </nav>
      <div className="settings-scroll" ref={content} onScroll={onScroll}>
        {available.map(([id, title]) => (
          <div
            key={id}
            className="settings-section"
            id={'settings-' + id}
            data-section={id}
            role="group"
            aria-label={title}
            tabIndex={-1}
            onFocus={() => setCurrent(id)}
          >
            {children[id]}
          </div>
        ))}
      </div>
    </div>
  )
}
