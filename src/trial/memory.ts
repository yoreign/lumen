import { trial } from '../edition'

if (!trial || typeof globalThis.lumenTrialFile !== 'function') throw Error('Missing trial assets')

function memory() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}

// A local file can share browser storage with other files. These private
// copies deliberately forget everything as soon as the document closes.
// Fail closed if this engine cannot install them.
Object.defineProperties(window, {
  localStorage: { value: memory() },
  sessionStorage: { value: memory() },
})
// A reload cannot resume a book or review from a previous trial.
if (history.state?.trial) history.replaceState(null, '', '#tour')
