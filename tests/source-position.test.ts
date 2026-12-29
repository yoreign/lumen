import { fixtureArchive } from './backup-fixture'
import { expect, it } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import { seed } from '../src/seed'
import { restoreVersion, saveNote } from '../src/versions'

it('preserves page positions through note edits, backup and recovery without changing older citations', async () => {
  const { data, files } = seed()
  const note = data.notes[0]
  const source = { bookId: data.books[0].id, page: 1, quote: '', fraction: 0.625 }
  const original = { ...note, source }
  data.notes[0] = original
  const changed = saveNote(data, original, { ...original, source: { ...source, fraction: 0 } })
  changed.cards[0].source = { ...source, fraction: 1 }
  const copy = (await parseBackup(await exportBackup(changed, async (id) => files[id]))).data
  expect(copy.notes[0].source?.fraction).toBe(0)
  expect(copy.cards[0].source?.fraction).toBe(1)
  expect(copy.notes[1].source).not.toHaveProperty('fraction')
  expect(restoreVersion(copy, copy.noteHistory![0]).note.source).toEqual(source)
})

it.each([-0.01, 1.01])('rejects an invalid source fraction of %s', async (fraction) => {
  const { data, files } = seed()
  data.notes[0].source!.fraction = fraction
  await expect(exportBackup(data, async (id) => files[id])).rejects.toThrow(/Invalid/)
  await expect(parseBackup(await fixtureArchive(data, files))).rejects.toThrow(/Invalid/)
})
