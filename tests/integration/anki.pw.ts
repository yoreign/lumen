import { readFile } from 'node:fs/promises'
import { type Page } from '@playwright/test'
import { parseDeck } from '../../src/recall/plainText'
import { downloadBackup } from './download'
import { expect, test } from './harness'

const deckName = 'Lab journal::Patterns – Δ'
const fixture = (name: string) => 'tests/fixtures/anki/' + name + '.apkg'
const transfer = (page: Page) => page.getByRole('region', { name: 'Flashcard transfer' })
async function open(page: Page) {
  await page.getByRole('button', { name: 'Import or export flashcards' }).click()
  const panel = transfer(page)
  await expect(panel.getByRole('button', { name: 'Choose file' })).toBeFocused()
  return panel
}

test('a modern Anki deck previews every supported card, reports skipped media, and imports only after confirmation', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto('/#cards')
  const panel = await open(page)
  expect(requests.filter((url) => /\/(?:worker-|sqlite3-)/.test(url))).toEqual([])
  await panel.getByLabel('Flashcard file').setInputFiles(fixture('mixed-modern'))
  await expect(panel.getByRole('status')).toHaveText('12 flashcards ready. 0 duplicates skipped.', {
    timeout: 24000,
  })
  await expect(panel.getByRole('list', { name: 'Skipped flashcards' })).toContainText(
    '2 flashcards skipped · Images, sound or other media',
  )
  await expect(panel.getByText('14 flashcards in this file.')).toBeVisible()
  await expect(panel.getByRole('cell', { name: 'What does 3 < 5 mean?' })).toBeVisible()
  await expect(panel.locator('img, script, audio, video, iframe')).toHaveCount(0)
  expect(requests.filter((url) => url.includes('checker.png'))).toEqual([])
  await expect(page.getByRole('button', { name: 'Review now 12' })).toBeVisible()
  const next = panel.getByRole('button', { name: 'Next preview' })
  await next.click()
  await expect(panel.getByRole('row', { name: /Parallel pairs Opposite sides/ })).toBeVisible()
  await next.click()
  await next.click()
  await expect(panel.getByText('A triangle has three sides and [count] corners.')).toBeVisible()
  await expect(panel.getByText('Unlike […], […] points towards the Antarctic.')).toBeVisible()
  await panel.getByRole('button', { name: 'Import 12 flashcards' }).click()
  await expect(page.getByText('12 flashcards imported', { exact: true })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: /12 flashcards Lab journal/ }).click()
  await page.getByLabel('Filter by status').selectOption('New')
  await expect(page.getByRole('button', { name: 'Review now 12' })).toBeVisible()
  await page.getByRole('button', { name: /A triangle has three sides and/ }).click()
  await expect(page.locator('.lc-expanded > p')).toHaveText(
    'A triangle has three sides and three corners.\n\nCount each edge once.',
  )
  await page.getByRole('button', { name: 'Review flashcard' }).click()
  await expect(page.getByRole('heading', { name: /A triangle has three sides and/ })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.locator('.lc-answer-copy')).toContainText('Count each edge once.')
  await page.keyboard.press('4')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await open(page)
  await panel.getByLabel('Flashcard file').setInputFiles(fixture('mixed-legacy-scheduled'))
  await expect(panel.getByRole('status')).toHaveText('0 flashcards ready. 12 duplicates skipped.', {
    timeout: 24000,
  })
  await expect(panel.getByRole('button', { name: 'Import 0 flashcards' })).toBeDisabled()
  await panel.getByRole('button', { name: 'Close flashcard transfer' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const { data } = await downloadBackup(page)
  expect(data.cards.filter((card) => card.deck === deckName)).toHaveLength(12)
  expect(data.cards.filter((card) => card.deck === deckName && !!card.schedule)).toHaveLength(1)
  expect(data.logs).toHaveLength(1)
})

test('a metadata-free .anki2 package stays readable at phone width and exports to plain text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#cards')
  const panel = await open(page)
  await panel.getByLabel('Flashcard file').setInputFiles(fixture('basic-legacy1'))
  await expect(panel.getByRole('status')).toHaveText('3 flashcards ready. 0 duplicates skipped.', {
    timeout: 24000,
  })
  expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  await expect(panel.getByText('7 °C.\nIt is 4 °C warmer.')).toBeVisible()
  await panel.getByRole('button', { name: 'Import 3 flashcards' }).click()
  await page.getByRole('button', { name: /3 flashcards Field notes/ }).click()
  await open(page)
  const downloading = page.waitForEvent('download')
  await panel.getByRole('button', { name: 'Export 3 flashcards' }).click()
  const download = await downloading
  const exported = parseDeck(await readFile(await download.path(), 'utf8'))
  expect(exported.cards).toHaveLength(3)
  expect(exported.cards).toContainEqual({
    deck: 'Field notes',
    front: 'What does 3 < 5 mean?',
    back: 'Three is smaller than five.\n3 & 5 are odd.',
  })
})

test('failed package reads and dismissed previews never change the library', async ({ page }) => {
  await page.goto('/#cards')
  const panel = await open(page)
  const choose = panel.getByLabel('Flashcard file')
  await choose.setInputFiles({
    name: 'unreadable.apkg',
    mimeType: 'application/zip',
    buffer: Buffer.from('not a deck'),
  })
  await expect(panel.getByRole('alert')).toContainText('Your flashcards are unchanged.')
  await expect(panel.getByRole('button', { name: /Import [0-9]/ })).toHaveCount(0)
  await choose.setInputFiles(fixture('mixed-legacy-scheduled'))
  await expect(panel.getByRole('status')).toHaveText('12 flashcards ready. 0 duplicates skipped.', {
    timeout: 24000,
  })
  await panel.getByRole('button', { name: 'Import 12 flashcards' }).press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Import or export flashcards' })).toBeFocused()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Review now 12' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Lab journal/ })).toHaveCount(0)
})
