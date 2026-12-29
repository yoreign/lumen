import { exportBackup, parseBackup } from '../backup'
import type { Library } from '../types'
import type { Store } from '../store'
import { sameFile } from './files'

export const inventory = (data: Library) => ({
  Books: data.books.length,
  Notes: data.notes.length,
  Highlights: data.highlights.length,
  Flashcards: data.cards.length,
  Reviews: data.logs.length,
  Boards: data.boards?.length ?? 0,
  'Note versions': data.noteHistory?.length ?? 0,
})

// Only retain counts after validation. The user's current library is
// never replaced, even transiently, and no attachment goes into IndexedDB.
export async function inspectBackup(file: Blob, progress: (value: number) => void) {
  const { data, files } = await parseBackup(file, progress)
  return {
    counts: inventory(data),
    files: Object.keys(files).length,
    version: Number(await file.slice(6, 7).text()),
    comparison: !!data.comparison,
    forecast: !!data.forecast,
  }
}

export type Match = 'identical' | 'different' | 'changed'
export async function compareBackup(
  file: Blob,
  data: Library,
  store: Store,
  signal: AbortSignal,
  progress: (value: number) => void,
): Promise<Match> {
  signal.throwIfAborted()
  if (store.snapshot().status !== 'saved') return 'changed'
  let same = false
  const checked = await store.prepareBackup(data, async () => {
    const candidate = await exportBackup(data, store.getBlob, (n) => {
      signal.throwIfAborted()
      progress(n)
    })
    same = await sameFile(file, candidate, signal)
    return candidate
  })
  // The revision check covers the byte comparison too. A matching older
  // tab cannot vouch for the most recent library on disk.
  if (!checked) return 'changed'
  return same ? 'identical' : 'different'
}
