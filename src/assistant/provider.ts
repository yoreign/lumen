import { useSyncExternalStore } from 'react'
import { canConnect, type useConnection } from './codex'

type Connection = ReturnType<typeof useConnection>['state']
export type Provider = 'codex' | 'browser' | 'off'
type Preference = { choice?: Provider; temporary?: boolean }
const key = 'lumen-ai-connector'
const listeners = new Set<() => void>()

function read(): Preference {
  try {
    const value = localStorage.getItem(key)
    if (value === 'codex' || value === 'browser' || value === 'off') return { choice: value }
  } catch {
    // Private browsing can disable storage. Detection still works.
  }
  return {}
}

let preference = read()
function snapshot() {
  return preference
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
function update(next: Preference) {
  preference = next
  for (const listener of listeners) listener()
}
export function chooseProvider(choice: Provider) {
  try {
    localStorage.setItem(key, choice)
    update({ choice })
  } catch {
    update({ choice, temporary: true })
  }
}
if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key !== key && event.key !== null) return
    try {
      if (event.storageArea === localStorage) update(read())
    } catch {
      // Keep a local choice when another tab cannot share its preference.
    }
  })

// An explicit choice stays put even if its provider becomes unavailable.
// Never silently send a browser-only request to a remote model.
export function resolveProvider(
  choice: Provider | undefined,
  state: Connection,
  browser: boolean,
): Provider | 'checking' {
  if (choice) return choice
  if (state === 'checking') return 'checking'
  if (state === 'ready' || state === 'login' || state === 'missing') return 'codex'
  return browser ? 'browser' : 'off'
}

export function useProviderSetting(state: Connection) {
  const saved = useSyncExternalStore(subscribe, snapshot, snapshot)
  const provider = resolveProvider(
    saved.choice,
    typeof location !== 'undefined' && canConnect() ? state : 'disabled',
    'LanguageModel' in globalThis,
  )
  return { provider, detected: !saved.choice, temporary: saved.temporary }
}

export function useProvider(state: Connection) {
  return useProviderSetting(state).provider
}
