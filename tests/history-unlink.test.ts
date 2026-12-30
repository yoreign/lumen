import { it, expect } from 'vitest'
import { deleteEntry, entryUses, resolveUse, restoreEntry } from '../src/zettel/deletion'
import { restoreVersion } from '../src/versions'
import { blank } from '../src/seed'
const base = { created: 1, updated: 1, tags: [], links: [] }
const src = { entryId: 'x', bookId: 'guide', page: 1, quote: 'Hello', start: 5, end: 10 }
const target = {
  ...base,
  id: 'x',
  role: 'reference' as const,
  title: 'Example',
  body: 'Retired quote',
  source: src,
}
const claim = {
  ...base,
  id: 'c',
  body: 'Read [[Example]].',
  title: 'Main note',
  links: ['x'],
  source: src,
  sources: [src],
}
const book = {
  id: 'guide',
  title: 'One',
  format: 'epub' as const,
  author: 'Test',
  updated: 1,
  page: 1,
  pages: 1,
  fraction: 0,
}
it.each([false, true])(
  'does not recreate a reference link after explicit unlink while retired=%s',
  (retired) => {
    let data: import('../src/types').Library = { ...blank(), books: [book], notes: [target, claim] }
    for (let i = 0; i < 3; i++) {
      const [use] = entryUses(data, target)
      data = resolveUse(data, target, use, use.parts[0])
    }
    expect(entryUses(data, target)).toHaveLength(0)
    if (retired) {
      data = deleteEntry(data, target)
      data = restoreEntry(data, data.deletedEntries![0])
    }
    const res = restoreVersion(data, data.noteHistory!.at(-1)!)
    const restored = res.data.notes.find((n) => n.role === 'reference')
    expect(entryUses(res.data, restored!)).toHaveLength(0)
  },
)
