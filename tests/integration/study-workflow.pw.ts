import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { deleteEntry } from '../../src/zettel/deletion'
import { saveNote } from '../../src/versions'
import type { Locator, Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { blank } from '../../src/seed'
import type { Library, Note } from '../../src/types'
import { createCard } from '../../src/recall/create'
import { epubFixture } from '../reader/fixtures'
import { rejectWrite } from './blocked'
import { downloadBackup } from './download'
import { test, expect } from './harness'

const button = (p: Page | Locator, name: string) => p.getByRole('button', { name, exact: true })
const modal = (p: Page) => p.getByRole('dialog')
const selected = 'Stars are visible after dusk.'
const comment = 'The horizon hides the light from the sun.'
const at = Date.now() - 5_000
const title = 'Which change matters?'
const first = 'The quiet of the night'

function note(id: string, name: string, body: string): Note {
  return { id, title: name, body, created: at, updated: at, tags: [], links: [] }
}
function example(): Library {
  const data = blank()
  data.books = [
    {
      id: 'book',
      title: 'Field notes',
      author: 'Lumen',
      format: 'epub',
      pages: 2,
      page: 1,
      fraction: 0,
      updated: at,
    },
  ]
  for (let i = 0; i < 10; i++) {
    const quote = i === 0 ? selected : 'Observation ' + i
    const source = {
      bookId: 'book',
      page: 1,
      entryId: 'ref-' + i,
      highlightId: 'h-' + i,
      quote,
      start: 50 + 50 * i,
      end: 50 + 50 * i + quote.length,
    }
    data.notes.push({
      ...note(source.entryId, quote, i === 0 ? comment : i < 3 ? 'Margin comment ' + i : ''),
      role: 'reference',
      source,
      flagged: i === 0 || undefined,
    })
    data.highlights.push({ ...source, id: source.highlightId, color: 'mint' })
  }
  data.notes.push(
    { ...note('fleeting1', first, 'Listen to the night birds.'), role: 'fleeting' },
    { ...note('fleeting2', 'What is still visible?', 'Check again tomorrow.'), role: 'fleeting' },
    { ...note('filed', 'Earlier thought', 'Already considered.'), role: 'fleeting', filed: true },
    note('main', 'The twilight interval', 'Light persists after sunset.'),
  )
  data.cards = [createCard({ front: title, back: 'The amount of light.', id: 'review' }, at)]
  return data
}
async function load(p: Page, data = example()) {
  const file = await exportBackup(data, async () => new Blob([new Uint8Array(epubFixture().buffer)]))
  await p.goto('/#desk')
  await button(p, 'Settings').click()
  await p.getByLabel('Backup file').setInputFiles({
    name: 'observation.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await button(p, 'Restore backup').click()
  await expect(p.getByText('Backup loaded', { exact: true })).toBeVisible()
}
async function snapshot(p: Page) {
  await button(p, 'Settings').click()
  const result = await downloadBackup(p)
  await p.keyboard.press('Escape')
  return result.data
}
test('Desk and the empty search panel withhold an active passage until it is revealed', async ({
  page: p,
}) => {
  const data = example()
  data.flow = { passage: data.notes[0].source, draft: 'An unfinished thought.', step: 1, started: at }
  await load(p, data)
  await p.goto('/#flow')
  await expect(p.getByRole('textbox', { name: 'Your explanation' })).toBeVisible()
  await p.locator('.rail .search-launch').click()
  await expect(modal(p)).toBeVisible()
  await expect(modal(p)).not.toContainText(selected)
  await expect(modal(p)).not.toContainText(comment)
  await p.keyboard.press('Escape')
  await p.goto('/#desk')
  await expect(p.getByText('Recent notes', { exact: true })).toBeVisible()
  await expect(p.getByRole('main')).not.toContainText(selected)
  await p.goto('/#notes/ref-0')
  await button(p, 'Delete reference entry').click()
  await expect(modal(p)).toContainText('Finish the exercise first')
  await expect(modal(p)).not.toContainText(selected)
})

test('ten highlights and three comments make one reference note. Only the flag and two fleeting notes enter the Inbox', async ({
  page: p,
}) => {
  await load(p)
  await button(p, 'Settings').click()
  await expect(modal(p)).toContainText('1 book · 5 notes · 1 flashcard · 0 reviews')
  await expect(modal(p)).toContainText('1 main note · 3 fleeting notes · 1 reference note (10 entries)')
  await p.keyboard.press('Escape')
  const rail = p.getByRole('navigation', { name: 'Workspace' })
  await expect(rail.getByRole('button', { name: /Flashcards 1/ })).toBeVisible()
  await button(rail, 'Reference notes').click()
  await expect(p.getByText('1 book · 10 entries')).toBeVisible()
  await expect(p.locator('.reference-book')).toHaveCount(1)
  await p.getByLabel('Filter reference entries').selectOption('flagged')
  await expect(p.getByText('1 book · 1 entry')).toBeVisible()
  await expect(p.locator('.reference-matches')).toContainText(selected)
  await rail.getByRole('button', { name: /Inbox 3/ }).click()
  const list = p.locator('.notes-list')
  await expect(list.locator('button')).toHaveCount(3)
  await expect(button(p.getByRole('main'), 'Review 1 flashcard')).toBeVisible()
  await expect(list).not.toContainText(title)
  await expect(list).not.toContainText('Earlier thought')
  await expect(list).not.toContainText('Observation 1')
  const study = async (name: string, answer: string, action: string) => {
    await list.locator('button').filter({ hasText: name }).click()
    await button(p.getByRole('article'), 'Create flashcard').click()
    await expect(p.getByRole('textbox', { name: 'Back', exact: true })).toHaveValue(answer)
    await p.getByRole('textbox', { name: 'Front', exact: true }).fill('Why save ' + name + '?')
    await button(p, 'Save flashcard').click()
    await button(p.locator('.toast'), action).click()
    await expect(p.getByLabel('Filter note type')).toHaveValue('inbox')
    await expect(list).not.toContainText(name)
  }
  await study(selected, comment, 'Remove flag')
  await expect(list.locator('button')).toHaveCount(2)
  await study(first, 'Listen to the night birds.', 'File fleeting note')
  await expect(list.locator('button')).toHaveCount(1)
  await button(p.getByRole('article'), 'File fleeting note').click()
  await expect(p.getByRole('heading', { name: 'Inbox clear' })).toBeVisible()
  const saved = await snapshot(p)
  expect(saved.cards).toHaveLength(3)
  expect(saved.cards.find((c) => c.source?.entryId === 'ref-0')?.back).toBe(comment)
  expect(saved.cards.find((c) => c.noteId === 'fleeting1')?.back).toBe('Listen to the night birds.')
  expect(saved.highlights).toHaveLength(10)
  await p.reload()
  await expect(p.getByRole('heading', { name: 'Inbox clear' })).toBeVisible()
})

test('deletion links to every use, requires manual unlinking or replacement and recovers without restoring old links', async ({
  page: p,
}) => {
  const data = example()
  const main = data.notes.find((n) => n.id === 'main')!
  main.sources = [data.notes[0].source!, data.notes[1].source!]
  main.source = main.sources[0]
  main.body = 'A first observation.[^1] A second observation.[^2]'
  data.cards[0].source = main.source
  await load(p, data)
  await p.goto('/#notes/ref-0')
  await button(p, 'Delete reference entry').click()
  const dialog = modal(p)
  const remove = button(dialog, 'Delete reference entry and highlight')
  await expect(remove).toBeDisabled()
  await expect(dialog).toContainText('2 items still use this entry')
  await dialog.getByRole('button', { name: /Main note.*twilight/ }).click()
  await expect(dialog.locator('.delete-excerpt mark')).toHaveText('Source 1')
  await expect(dialog.locator('.delete-excerpt sup')).toHaveText('Source 2')
  await expect(dialog).not.toContainText('[^1]')
  await dialog.getByLabel('Replacement reference entry').selectOption('ref-1')
  await expect(dialog).toContainText('This entry is already cited')
  await button(dialog, 'Open main note').click()
  await expect(p.getByRole('article')).toContainText(main.title)
  await button(p, 'Back to review').click()
  await dialog.getByRole('button', { name: /Main note.*twilight/ }).click()
  await button(dialog, 'Unlink').click()
  await expect(dialog).toContainText('1 item still uses this entry')
  await expect(remove).toBeDisabled()
  await dialog.getByRole('button', { name: /Flashcard.*change matters/ }).click()
  await dialog.getByLabel('Replacement reference entry').selectOption('ref-2')
  await expect(dialog).toContainText('Observation 2')
  await button(dialog, 'Replace link').click()
  await expect(remove).toBeEnabled()
  await rejectWrite(p, 'notes')
  await remove.click()
  await expect(dialog.getByRole('alert')).toContainText('Your original work is intact')
  await expect(dialog).toContainText(comment)
  await remove.click()
  await expect(p.getByText('Reference entry deleted', { exact: true })).toBeVisible()
  await p.reload()
  const removed = await snapshot(p)
  const after = removed.notes.find((n) => n.id === main.id)!
  expect(after.body).toBe('A first observation. A second observation.[^1]')
  expect(after.sources).toEqual([data.notes[1].source])
  expect(after.source).toEqual(data.notes[1].source)
  expect(removed.highlights).toHaveLength(9)
  expect(removed.cards[0].updated).toBeGreaterThan(data.cards[0].updated)
  expect(removed.cards[0]).toEqual({
    ...data.cards[0],
    source: data.notes[2].source,
    updated: removed.cards[0].updated,
  })
  expect(removed.notes.some((n) => n.id === 'ref-0')).toBe(false)
  expect(removed.deletedEntries?.[0].note.body).toBe(comment)
  await p.keyboard.press('Control+k')
  await modal(p).locator('input').first().fill('horizon hides')
  await expect(modal(p)).not.toContainText(comment)
  await p.keyboard.press('Escape')
  await button(p, 'Settings').click()
  await button(modal(p), 'Note history').click()
  await button(modal(p), 'Deleted reference entries (1)').click()
  await expect(modal(p).getByRole('region', { name: 'Deleted entry preview' })).toContainText(comment)
  await button(modal(p), 'Restore entry').click()
  await expect(p.getByRole('article')).toContainText(comment)
  const restored = await snapshot(p)
  expect(restored.highlights).toHaveLength(10)
  expect(restored.notes.find((n) => n.id === main.id)?.sources).toEqual(after.sources)
  expect(restored.cards).toEqual(removed.cards)
  expect(restored.deletedEntries ?? []).toHaveLength(0)
})

test('a reference shelf unifies older highlights, searches comments and transfers each book as a filed fleeting note', async ({
  page: p,
}) => {
  const data = example()
  const old = data.notes[9]
  data.notes = data.notes.filter((n) => n !== old)
  delete data.highlights[9].entryId
  const main = data.notes.find((n) => n.id === 'main')!
  main.source = { ...old.source!, entryId: undefined }
  main.sources = [main.source, data.notes[0].source!]
  await load(p, data)
  const rail = p.getByRole('navigation', { name: 'Workspace' })
  await button(rail, 'Reference notes').click()
  await expect(p).toHaveTitle('Reference notes · Lumen')
  await expect(p.getByText('1 book · 10 entries')).toBeVisible()
  await p.getByLabel('Filter reference entries').selectOption('open')
  await expect(p.getByText('1 book · 8 entries')).toBeVisible()
  await expect(p.locator('.reference-matches')).not.toContainText(old.title)
  await p.getByLabel('Filter reference entries').selectOption('all')
  await p.getByLabel('Search reference notes').fill('horizon hides')
  await expect(p.locator('.reference-matches')).toContainText(comment)
  await p.getByLabel('Search reference notes').fill(old.title)
  await p.locator('.reference-matches button').click()
  await expect(modal(p)).toContainText(old.title)
  await p.keyboard.press('Escape')
  await button(p, 'Settings').click()
  await button(modal(p), 'Import or export Markdown').click()
  const pending = p.waitForEvent('download')
  await button(modal(p), 'Export Markdown').click()
  const zip = unzipSync(await readFile(await (await pending).path()))
  const files = Object.keys(zip).filter((f) => f.startsWith('Notes/Reference note - '))
  expect(files).toEqual(['Notes/Reference note - Field notes.md'])
  const writing = strFromU8(zip[files[0]])
  expect(writing).toContain(comment)
  expect(writing).toContain(old.title)
  expect(writing.match(/^## Section/gm)).toHaveLength(10)
  expect(strFromU8(zip['Notes/' + main.title + '.md'])).toContain('2. Field notes · § 1')
  await p.getByLabel('Markdown files').setInputFiles({
    name: 'Notebook.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(zip[files[0]]),
  })
  await expect(modal(p)).toContainText('Filed fleeting note')
  await button(modal(p), 'Import notes').click()
  await expect(p.getByRole('article')).toContainText(comment)
  await expect(p.getByRole('article')).toContainText('Filed')
  await expect(rail.getByRole('button', { name: /Inbox 3/ })).toBeVisible()
  const saved = await snapshot(p)
  expect(saved.notes.find((n) => n.title === 'Notebook')).toMatchObject({
    role: 'fleeting',
    filed: true,
  })
  expect(saved.highlights).toHaveLength(10)
})

test('clearing edit history and one recovery copy leaves the other intact after 55 edits and backup restore', async ({
  page: p,
}) => {
  let data = example()
  const [written, plain] = [data.notes[0], data.notes[7]]
  data = deleteEntry(data, written)
  data = deleteEntry(data, plain)
  for (let i = 0; i < 55; i++) {
    const old = data.notes.find((n) => n.id === 'main')!
    data = saveNote(data, old, { ...old, body: 'A new observation ' + i, updated: at + i + 1 })
  }
  expect(data.noteHistory).toHaveLength(50)
  await load(p, data)
  const history = async () => {
    await button(p, 'Settings').click()
    await button(modal(p), 'Note history').click()
  }
  await history()
  await button(modal(p), 'Clear edit history').click()
  await button(modal(p), 'Clear edit history').click()
  await expect(p.getByText('Note history cleared', { exact: true })).toBeVisible()
  await p.reload()
  await history()
  await button(modal(p), 'Deleted reference entries (2)').click()
  await modal(p)
    .getByRole('checkbox', { name: 'Select ' + plain.title })
    .check()
  await button(modal(p), 'Clear selected (1)').click()
  await expect(modal(p)).toContainText(plain.title)
  await expect(modal(p)).not.toContainText(written.title)
  await button(modal(p), 'Cancel').click()
  await expect(modal(p).getByRole('checkbox', { name: 'Select ' + plain.title })).toBeChecked()
  await button(modal(p), 'Clear selected (1)').click()
  await button(modal(p), 'Delete permanently').click()
  await expect(modal(p).getByRole('region', { name: 'Deleted entry preview' })).toContainText(comment)
  await p.keyboard.press('Escape')
  const after = await snapshot(p)
  expect(after.noteHistory ?? []).toHaveLength(0)
  expect(after.deletedEntries).toHaveLength(1)
  expect(JSON.stringify(after)).not.toContain(plain.title)
  expect(after.notes.find((n) => n.id === 'main')?.body).toBe('A new observation 54')
  await load(p, after)
  await history()
  await button(modal(p), 'Deleted reference entries (1)').click()
  await button(modal(p), 'Restore entry').click()
  await expect(p.getByRole('article')).toContainText(comment)
  await p.reload()
  await expect(p.getByRole('article')).toContainText(comment)
  const restored = await snapshot(p)
  expect(restored.highlights).toHaveLength(9)
  expect(restored.deletedEntries ?? []).toHaveLength(0)
})
