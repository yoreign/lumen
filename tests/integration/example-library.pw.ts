import { exportBackup } from '../../src/backup'
import { assignAddresses } from '../../src/zettel/branches'
import { start } from '../../src/forecast/model'
import { blank, seed } from '../../src/seed'
import { downloadBackup } from './download'
import { expect, goToDesk, test } from './harness'

test('a personal v8 archive can add and remove examples without losing edits, sessions, links or book bytes', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const { data, files } = seed()
  const book = { ...data.books[0], author: 'Independent library', title: 'My private guide' }
  const first = {
    ...data.notes[0],
    id: 'idea-personal',
    title: 'Field observation',
    links: ['idea-0'],
    descriptions: [{ to: 'idea-0', label: 'challenges', reason: 'My evidence' }],
  }
  const second = { ...data.notes[0], body: 'An independent note with a familiar title' }
  const board = {
    ...data.boards[0],
    draft: 'An early draft',
    structure: { kind: 'hub' as const, steps: [{ noteId: first.id }, { noteId: second.id, level: 1 }] },
  }
  const card = { ...data.cards[0], id: 'sample-personal', front: 'My own question', noteId: first.id }
  const personal = {
    ...blank(),
    books: [book],
    notes: [first, second],
    boards: [board],
    cards: [card],
    flow: { noteId: first.id, step: 1, draft: 'A private thought', started: 1000 },
    forecast: start(
      undefined,
      { id: 'forecast', noteId: first.id, cue: 'Explain', reference: 'My notes', prediction: 'likely' },
      Date.now(),
    ),
  }
  // A different, valid EPUB occupies the first starter key.
  const bytes = files['guide-2']
  const archive = await exportBackup(personal, async () => bytes)
  expect(await archive.slice(0, 8).text()).toBe('LUMEN-8\n')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const modal = page.getByRole('dialog')
  await goToDesk(page)
  await button('Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'personal.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await expect(modal.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await button('Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await button('Settings').click()
  await expect(button('Remove examples')).toHaveCount(0)
  await button('Add examples').click()
  await button('Add examples').click()
  await expect(modal).toHaveCount(0)
  await button('Settings').click()
  const mixed = await downloadBackup(page)
  expect(mixed.data.notes).toHaveLength(17)
  expect(mixed.data.boards).toHaveLength(2)
  expect(await mixed.files[book.id].arrayBuffer()).toEqual(await bytes.arrayBuffer())
  await button('Remove examples').click()
  await expect(modal).toContainText('3 guides, 15 main notes, 12 flashcards, and 1 board')
  await expect(modal).not.toContainText(/closes the current one-day check|ends the open Flow session/)
  await button('Remove examples').click()
  await expect(modal).toHaveCount(0)
  await expect(button('Settings')).toBeEnabled()
  await page.reload()
  await button('Settings').click()
  await expect(button('Add examples')).toBeVisible()
  const restored = await downloadBackup(page)
  expect(restored.data).toEqual({ ...personal, notes: assignAddresses(personal.notes) })
  expect(await restored.files[book.id].arrayBuffer()).toEqual(await bytes.arrayBuffer())
})

test('a modified EPUB with the original guide ID, metadata and byte length survives removal and reload', async ({
  page,
}) => {
  const { strFromU8, strToU8, unzipSync, zipSync } = await import('fflate')
  const { data, files } = seed()
  const book = data.books[0]
  const original = files[book.id]
  // Only the generated fixture is unpacked. Change a word and write a valid EPUB.
  const entries = unzipSync(new Uint8Array(await original.arrayBuffer()))
  entries['0.xhtml'] = strToU8(strFromU8(entries['0.xhtml']).replace('Trying', 'Typing'))
  const changed = new Uint8Array(zipSync(entries, { level: 0 }))
  expect(changed.length).toBe(original.size)
  const personal = new Blob([changed], { type: original.type })
  const archive = await exportBackup(data, async (id) => (id === book.id ? personal : files[id]))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const modal = page.getByRole('dialog')
  await goToDesk(page)
  await button('Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'altered.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await expect(modal.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await button('Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await button('Settings').click()
  const reason = /The Art of Memory.*file differs/
  await expect(modal).toContainText(reason)
  await button('Remove examples').click()
  await expect(modal).toContainText('2 guides, 15 main notes')
  await expect(modal).toContainText(reason)
  await button('Remove examples').click()
  await expect(button('Settings')).toBeEnabled()
  await page.reload()
  await expect(page.getByRole('button', { name: /Example library.*Take a tour/ })).toHaveCount(0)
  await button('Settings').click()
  await expect(button('Add examples')).toBeVisible()
  await expect(modal).toContainText(reason)
  const after = await downloadBackup(page)
  expect(after.data.books).toEqual([book])
  expect(after.data.cards).toEqual([])
  expect(new Uint8Array(await after.files[book.id].arrayBuffer())).toEqual(changed)
})
