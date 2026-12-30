import { readFile } from 'node:fs/promises'
import { parseDeck } from '../../src/recall/plainText'
import { expect, test } from './harness'

test('make a linked fill-in-the-blank card and undo the transformation', async ({ page }) => {
  await page.goto('/#cards')
  await page.getByRole('button', { name: 'Create flashcard', exact: true }).click()
  const front = page.getByLabel('Front', { exact: true })
  const back = page.getByLabel('Back', { exact: true })
  const sentence = 'Jupiter is the largest planet.'
  await front.fill(sentence)
  const hideWord = async () => {
    await front.press('Home')
    await page.keyboard.press('Control+Shift+ArrowRight')
    await page.getByRole('button', { name: 'Hide selection' }).click()
    await expect(front).toHaveValue('[…] is the largest planet.')
    await expect(back).toHaveValue('Jupiter')
  }
  await hideWord()
  await page.getByRole('button', { name: 'Undo blank' }).click()
  await expect(front).toHaveValue(sentence)
  await expect(back).toHaveValue('')
  await hideWord()
  await page.getByLabel('Deck', { exact: true }).fill('Planet facts')
  await page.getByLabel('Linked note').selectOption({ label: 'Retrieval practice' })
  await page.keyboard.press('Control+Enter')
  await page.getByRole('button', { name: /1 flashcard Planet facts/ }).click()
  const row = page.getByRole('button', { name: /is the largest planet/ })
  await row.click()
  await expect(page.getByRole('button', { name: 'Retrieval practice', exact: true })).toBeVisible()
  await expect(page.getByText('Jupiter', { exact: true })).toBeVisible()
})

test('flag, bury, reload and restore a card for review', async ({ page }) => {
  await page.goto('/#cards')
  await page.getByRole('button', { name: 'Browse flashcards', exact: true }).click()
  const row = page.getByRole('button', { name: /checking it again/ })
  await row.click()
  await page.getByRole('button', { name: 'Flag', exact: true }).click()
  await page.getByRole('button', { name: 'Bury until tomorrow' }).click()
  await expect(row).toContainText('Buried')
  await page.reload()
  await page.getByRole('button', { name: 'Browse flashcards', exact: true }).click()
  await page.getByLabel('Filter by status').selectOption('Flagged')
  await expect(row).toContainText('Buried')
  await row.click()
  await page.getByRole('button', { name: 'Unbury' }).click()
  await expect(row).toContainText('New')
  await page.getByRole('button', { name: 'Review flashcard' }).click()
  await expect(page.getByRole('button', { name: 'Flag flashcard' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('heading', { name: /checking it again/ })).toBeVisible()
})

test('a missed card reappears when its learning step is due, with each attempt counted once', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 8, 17, 10) })
  await page.goto('/#cards')
  await page.getByRole('textbox', { name: 'Search flashcards' }).fill('checking it again')
  await page.getByRole('button', { name: /Review now/ }).click()
  await expect(page.getByRole('heading', { name: /checking it again/ })).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('1')
  const repeat = page.getByRole('button', { name: 'Review now', exact: true })
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await expect(repeat).toHaveCount(0)
  await page.clock.fastForward(61_000)
  await repeat.click()
  await expect(page.getByRole('heading', { name: /checking it again/ })).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('1')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Insights', exact: true }).click()
  await expect(page.getByText('2 attempts across 1 distinct flashcard.')).toBeVisible()
  await page.getByRole('button', { name: 'See 1 flashcard missed at least twice' }).click()
  await expect(page.getByLabel('Filter by status')).toHaveValue('Repeated misses')
  await expect(page.getByRole('button', { name: /checking it again/ })).toBeVisible()
  await page.getByRole('button', { name: 'Insights', exact: true }).click()
  await page.getByRole('button', { name: 'See today’s misses' }).click()
  await expect(page.getByLabel('Filter by status')).toHaveValue('Missed today')
  await expect(page.getByRole('button', { name: /checking it again/ })).toBeVisible()
})

test('search and J/K move through card rows without losing the deck filter', async ({ page }) => {
  await page.goto('/#cards')
  await page.getByRole('button', { name: /5 flashcards Memory/ }).click()
  await page.keyboard.press('/')
  const search = page.getByRole('textbox', { name: 'Search flashcards' })
  await expect(search).toBeFocused()
  await search.press('Enter')
  const first = page.getByRole('button', { name: /checking it again/ })
  const second = page.getByRole('button', { name: /three practice attempts/ })
  await expect(first).toBeFocused()
  await page.keyboard.press('j')
  await expect(second).toBeFocused()
  await page.keyboard.press('k')
  await expect(first).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(first).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByLabel('Filter by deck')).toHaveValue('Memory')
})

test('grade buttons stay fully visible at compact portrait and landscape sizes', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#review')
  await page.getByRole('button', { name: 'Show answer' }).click()
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    for (const label of ['Again', 'Hard', 'Good', 'Easy']) {
      await expect(page.getByRole('button', { name: new RegExp('^' + label) })).toBeInViewport({
        ratio: 1,
      })
    }
  }
})

test('preview and import literal text, export only the matching deck, and skip a duplicate reimport', async ({
  page,
}) => {
  await page.goto('/#cards')
  const toggle = page.getByRole('button', { name: 'Import or export flashcards' })
  await toggle.click()
  const transfer = page.getByRole('region', { name: 'Flashcard transfer' })
  const upload = transfer.getByLabel('Flashcard file')
  const txt =
    'Zenith\tThe point directly overhead.\nNadir\t<b>Below</b>\nZenith\tThe point directly overhead.'
  await upload.setInputFiles({ name: 'Stars.tsv', mimeType: 'text/plain', buffer: Buffer.from(txt) })
  await expect(transfer.getByRole('status')).toHaveText('2 flashcards ready. 1 duplicate skipped.')
  await expect(transfer.getByText('<b>Below</b>', { exact: true })).toBeVisible()
  await expect(transfer.locator('b')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Review now 12' })).toBeVisible()
  await transfer.getByLabel('Deck for unassigned flashcards').fill('Astronomy')
  await transfer.getByRole('button', { name: 'Import 2 flashcards' }).click()
  await page.getByRole('button', { name: /2 flashcards Astronomy/ }).click()
  await toggle.click()
  const ready = page.waitForEvent('download')
  await transfer.getByRole('button', { name: 'Export 2 flashcards' }).click()
  const download = await ready
  const bytes = await readFile(await download.path())
  expect(parseDeck(bytes.toString('utf8')).cards).toEqual([
    { front: 'Zenith', back: 'The point directly overhead.', deck: 'Astronomy' },
    { front: 'Nadir', back: '<b>Below</b>', deck: 'Astronomy' },
  ])
  await upload.setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'text/plain',
    buffer: bytes,
  })
  await expect(transfer.getByRole('status')).toHaveText('0 flashcards ready. 2 duplicates skipped.')
  await expect(transfer.getByRole('button', { name: 'Import 0 flashcards' })).toBeDisabled()
})

test('a malformed text import leaves the original library unchanged', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#cards')
  const toggle = page.getByRole('button', { name: 'Import or export flashcards' })
  await expect(toggle).toBeInViewport({ ratio: 1 })
  await toggle.click()
  const transfer = page.getByRole('region', { name: 'Flashcard transfer' })
  await transfer.getByLabel('Flashcard file').setInputFiles({
    name: 'broken.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Capital?\tLima\nMissing a back'),
  })
  await expect(transfer.getByRole('alert')).toHaveText(/Line 2.*unchanged/)
  await expect(transfer.getByRole('button', { name: /Import [0-9]/ })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Review now 12' })).toBeInViewport({ ratio: 1 })
})
