import { it, expect } from 'vitest'
import { seed } from '../src/seed'
import { estimateBackup, exportBackup, parseBackup } from '../src/backup'
import { readMarkdown } from '../src/markdown'

// LUMEN_LARGE_LIBRARY=1 npm test -- tests/library-capacity.test.ts
// Six valid batches, each below the 24 MiB Markdown selection limit.
const large = process.env.LUMEN_LARGE_LIBRARY === '1'
const length = large ? 1024 * 1024 : 512
it(
  'keeps accumulated Markdown imports and original books in a transferable archive',
  async () => {
    const { data, files } = seed()
    const original = data.notes.length
    const raw = 'Cooling water releases heat. Some observations need more context.\n'
    const body = raw.repeat(Math.ceil(length / raw.length)).slice(0, length - 1) + '!'
    for (let batch = 0; batch < 6; batch++) {
      const inputs = Array.from(
        { length: 23 },
        (_, i) => new File([body], 'Trial ' + batch + ' item ' + i + '.md'),
      )
      const imported = await readMarkdown(inputs, data.notes)
      expect(imported.notes.length).toBe(23)
      data.notes.push(...imported.notes)
    }
    const estimate = await estimateBackup(data)
    expect(estimate.error).toBeUndefined()
    expect(estimate.bytes).toBeGreaterThan(length * 138)
    expect(estimate.version).toBe(large ? 6 : 3)
    const blob = await exportBackup(data, async (id) => files[id])
    expect(await blob.slice(0, 8).text()).toBe(large ? 'LUMEN-6\n' : 'LUMEN-3\n')
    const after = await parseBackup(blob)
    expect(after.data.notes.length).toBe(original + 138)
    for (const [i, n] of after.data.notes.entries()) {
      const expected = data.notes[i]
      expect(n.id).toBe(expected.id)
      expect(n.title).toBe(expected.title)
      expect(n.body === expected.body).toBe(true)
    }
    expect(after.data.books).toEqual(data.books)
    expect(after.data.cards).toEqual(data.cards)
    for (const [id, file] of Object.entries(files))
      expect(
        Buffer.compare(
          Buffer.from(await file.arrayBuffer()),
          Buffer.from(await after.files[id].arrayBuffer()),
        ),
      ).toBe(0)
    if (large)
      console.log(
        blob.size,
        'bytes,',
        after.data.notes.length,
        'notes,',
        after.data.books.length,
        'books',
      )
  },
  large ? 180000 : 20000,
)
