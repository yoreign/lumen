import { Monitor, Moon, MoonStar, Sun } from 'lucide-react'
import { assetUrl, trial } from './edition'

// Keep the user's choice separate from the colors currently being painted.
// Reader Auto and System both respond to a system change without a reload.
export const appearances = [
  { id: 'day', name: 'Day', icon: Sun, command: 'Switch to day mode', alias: 'Light theme' },
  { id: 'night', name: 'Night', icon: Moon, command: 'Switch to night mode', alias: 'Night theme' },
  {
    id: 'moonlight',
    name: 'Moonlight',
    icon: MoonStar,
    command: 'Switch to Moonlight',
    alias: 'Flow dark theme',
  },
  {
    id: 'system',
    name: 'System',
    icon: Monitor,
    command: 'Use system appearance',
    alias: 'Follow system theme',
  },
] as const
export type Appearance = (typeof appearances)[number]['id']
type Palette = Exclude<Appearance, 'system'>
const bars: Record<Palette, string> = { day: '#fdfcf9', night: '#151d21', moonlight: '#101c2d' }
const key = 'lumen-appearance'
const media = matchMedia('(prefers-color-scheme: dark)')
const initial = trial ? 'moonlight' : 'day'
const parse = (value: unknown): Appearance => appearances.find(({ id }) => id === value)?.id ?? initial
let preference: Appearance = initial
const listeners = new Set<() => void>()
export const getAppearance = () => preference
export const getPalette = (): Palette =>
  preference === 'system' ? (media.matches ? 'night' : 'day') : preference
export function watchAppearance(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function paint() {
  const root = document.documentElement
  const next = getPalette()
  // A fading button can briefly show the old text on the new paper.
  // Resolve both palettes in one style pass, then restore hover motion.
  if (root.dataset.appearance !== next) {
    const switching = root.dataset.appearance !== undefined
    if (switching) root.setAttribute('data-switching-appearance', '')
    root.dataset.appearance = next
    if (switching) {
      void root.offsetWidth
      root.removeAttribute('data-switching-appearance')
    }
  }
  document
    .querySelector('link[rel=icon]')
    ?.setAttribute('href', assetUrl(next === 'moonlight' ? '/moonlight.svg' : '/sun.svg'))
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bars[next])
  listeners.forEach((fn) => fn())
}
export function chooseAppearance(value: Appearance) {
  preference = value
  paint()
  try {
    localStorage.setItem(key, preference)
  } catch {
    /* Use this choice until reload. */
  }
}
try {
  preference = parse(localStorage.getItem(key))
} catch {
  /* Private storage modes may block localStorage. */
}
// An explicit launch link is a one-time choice. Consume it so a reload
// respects later changes and retain any book, note or study route.
const url = new URL(location.href)
if (!trial && url.searchParams.get('theme') === 'moonlight') {
  chooseAppearance('moonlight')
  url.searchParams.delete('theme')
  try {
    history.replaceState(history.state, '', url)
  } catch {
    /* An embedded browser can restrict history updates. */
  }
} else paint()
media.addEventListener('change', paint)
window.addEventListener('storage', (e) => {
  if (trial) return
  if (e.key !== key && e.key !== null) return
  // A suspended tab may receive several old changes after it resumes.
  // Use the last saved choice, even if a queued event predates our own click.
  try {
    if (e.storageArea !== localStorage) return
    preference = parse(localStorage.getItem(key))
  } catch {
    return
  }
  paint()
})
