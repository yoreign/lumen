// Appearance follows this browser across workspaces. The reader can still
// select its own paper, sepia or night page.
export type Appearance = 'day' | 'night' | 'system'
const key = 'lumen-appearance'
const media = matchMedia('(prefers-color-scheme: dark)')
const parse = (value: unknown): Appearance => (value === 'night' || value === 'system' ? value : 'day')
let preference: Appearance = 'day'
const listeners = new Set<() => void>()
export const getAppearance = () => preference
export function watchAppearance(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function paint() {
  const dark = preference === 'night' || (preference === 'system' && media.matches)
  const root = document.documentElement
  const next = dark ? 'night' : 'day'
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
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#151d21' : '#fdfcf9')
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
paint()
media.addEventListener('change', paint)
window.addEventListener('storage', (e) => {
  if (e.key !== key && e.key !== null) return
  preference = parse(e.newValue)
  paint()
})
