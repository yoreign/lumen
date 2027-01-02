import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { withBlockedWrite } from './blocked'
import { downloadBackup } from './download'
import { longEpub } from '../reader/longBook'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const actions = (p: Page) => p.getByRole('group', { name: 'Passage actions' })
const quote = 'A delayed response can lead to overcorrection.'
const question = 'What risk does delayed feedback introduce?'

async function choose(p: Page) {
  await p.goto('/#reader/guide-1')
  await expect(button(p, 'Select text')).toBeVisible()
  await p.keyboard.press('s')
  await p.keyboard.press('ArrowDown')
  await expect.poll(() => p.evaluate(() => window.getSelection()?.toString().trim())).toBe(quote)
}

async function checkSource(p: Page, record: 'note' | 'card') {
  await button(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  const marks = data.highlights.filter((h) => h.quote === quote && h.bookId === 'guide-1')
  expect(marks).toHaveLength(1)
  const [{ id, start, end, entryId }] = marks
  expect(start).toEqual(expect.any(Number))
  expect(end).toEqual(expect.any(Number))
  const entries = data.notes.filter((n) => n.role === 'reference' && n.source?.highlightId === id)
  expect(entries).toHaveLength(1)
  expect(entries[0].id).toBe(entryId)
  expect(entries[0].body).toBe(record === 'card' ? '' : question)
  const saved =
    record === 'card'
      ? data.cards.find((card) => card.front === question)
      : data.notes.find((note) => note.body === question)
  expect(saved?.source).toMatchObject({
    bookId: 'guide-1',
    page: 2,
    start,
    end,
    quote,
    highlightId: id,
    entryId,
  })
  if (record === 'card') expect(saved).not.toHaveProperty('noteId')
}

test('H then C retains the exact passage before the highlight finishes saving', async ({ page }) => {
  await choose(page)
  await withBlockedWrite(page, async () => {
    await page.keyboard.press('Shift+h')
    await page.keyboard.press('c')
    await expect(field(page, 'Back')).toHaveValue(quote)
  })
  await expect(actions(page)).toHaveCount(0)
  await field(page, 'Front').fill(question)
  await page.keyboard.press('Control+Enter')
  await expect(button(page, 'Practice saved flashcard')).toBeVisible()
  await checkSource(page, 'card')
})

test('a second H keeps one reference entry available for a margin comment', async ({ page }) => {
  await choose(page)
  await withBlockedWrite(page, async () => {
    await page.keyboard.press('Shift+h')
    await page.keyboard.press('Shift+h')
    await expect(actions(page)).toContainText('Marked')
    await expect(actions(page).getByRole('button', { name: 'Add comment' })).toBeVisible()
    await expect(page.getByText('Saved to this book’s reference note')).toHaveCount(0)
  })
  await expect(page.getByText('Saved to this book’s reference note')).toBeVisible()
  await page.keyboard.press('m')
  await field(page, 'Margin comment').fill(question)
  await page.keyboard.press('Control+Enter')
  await expect(button(page, 'Open saved reference entry')).toBeVisible()
  await checkSource(page, 'note')
})

test('Escape during a pending save releases the highlighted source for subsequent cards', async ({
  page,
}) => {
  await choose(page)
  await withBlockedWrite(page, async () => {
    await page.keyboard.press('Shift+h')
    await expect(actions(page)).toContainText('Marked')
    await page.keyboard.press('Escape')
    await expect(actions(page)).toHaveCount(0)
  })
  await expect(page.getByText('Saved to this book’s reference note')).toBeVisible()
  await expect(actions(page)).toHaveCount(0)
  await page.keyboard.press('c')
  await expect(field(page, 'Back')).toHaveValue('')
})

test('moving focus to a saved note gives its card shortcut priority over a previous highlight', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await choose(page)
  await page.keyboard.press('m')
  const body = field(page, 'Margin comment')
  const observation = 'Check what has already happened before changing the tap again.'
  await body.fill(observation)
  await body.press('Control+Enter')
  await expect(page.getByRole('region', { name: 'Reading area' })).toBeFocused()
  await page.keyboard.press('s')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect
    .poll(() => page.evaluate(() => getSelection()?.toString().trim()))
    .toContain('Water a dry plant')
  await page.keyboard.press('Shift+h')
  await expect(actions(page)).toContainText('Marked')
  const row = page.locator('.reader-linked').filter({ hasText: 'Check what has already happened' })
  await row.focus()
  await expect(actions(page)).toHaveCount(0)
  await page.keyboard.press('c')
  await expect(field(page, 'Back')).toHaveValue(observation)
  await field(page, 'Front').fill(question)
  await page.keyboard.press('Control+Enter')
  await expect(button(page, 'Practice saved flashcard')).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const note = data.notes.find((n) => n.body === observation)!
  expect(note.source?.quote).toBe(quote)
  const saved = data.cards.find((c) => c.front === question)
  expect(saved?.source?.entryId).toBe(note.id)
  expect(saved?.source).toEqual(note.source)
  expect(saved?.noteId).toBeUndefined()
})

test('an unfinished draft warns when a longer highlight starts at the same word', async ({ page }) => {
  await choose(page)
  await page.keyboard.press('m')
  const body = field(page, 'Margin comment')
  await body.fill(question)
  await body.press('Escape')
  await expect(page.getByRole('region', { name: 'Reading area' })).toBeFocused()
  await page.keyboard.press('s')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Shift+ArrowDown')
  await expect
    .poll(() => page.evaluate(() => getSelection()?.toString().trim()))
    .toMatch(/^A delayed response[\s\S]*Water a dry plant/)
  await page.keyboard.press('Shift+h')
  await page.keyboard.press('m')
  await expect(
    page.getByText('Resuming your draft at Section 2. Save it before adding a new passage.'),
  ).toBeVisible()
  await expect(body).toHaveValue(question)
  await body.press('Control+Enter')
  await expect(button(page, 'Open saved reference entry')).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const saved = data.notes.find((n) => n.body === question)!
  expect(saved.source?.quote).toBe(quote)
  expect(saved.source?.highlightId).toBeUndefined()
  expect(
    data.highlights.some(
      (h) => h.quote.includes('Water a dry plant') && h.start === saved.source?.start,
    ),
  ).toBe(true)
})

test.describe('touch', () => {
  test.use({ hasTouch: true })
  test('a touch highlight halfway through a long chapter survives the picker reflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/#library')
    await button(page, 'Import book').tap()
    await page.getByLabel('Import book file').setInputFiles(longEpub())
    await expect(button(page, 'Select text')).toBeEnabled()
    const reader = page.getByRole('region', { name: 'Reading area' })
    await reader.evaluate((el) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.55))
    await expect
      .poll(() => page.locator('.reader-progress i').evaluate((el) => parseFloat(el.style.width)))
      .toBeCloseTo(27.5, 1)
    await button(page, 'Select text').tap()
    const painted = () =>
      page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      )
    await painted()
    const passage = await page.evaluate(() => getSelection()?.toString().trim() ?? '')
    expect(passage).toBeTruthy()
    expect(await reader.evaluate((el) => el.scrollTop)).toBeGreaterThan(1000)
    await button(page, 'Highlight').tap()
    await expect(page.getByText('Saved to this book’s reference note')).toBeVisible()
    await painted()
    await expect(actions(page)).toBeInViewport({ ratio: 1, timeout: 4000 })
    await actions(page).getByRole('button', { name: 'Create flashcard', exact: true }).tap()
    await expect(field(page, 'Back')).toHaveValue(passage)
  })
  test('the badge and notebook label remain accessible with an unfinished margin draft', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await choose(page)
    await page.keyboard.press('m')
    await field(page, 'Margin comment').fill(question)
    await expect(button(page, 'New')).toHaveAccessibleDescription(/1 unfinished/)
    await expect(button(page, 'Open reference note')).toBeVisible()
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(violations).toEqual([])
  })
  test('a phone keeps the mark, its actions and its quotation together', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/#reader/guide-1')
    await button(page, 'Select text').tap()
    await button(page, 'Next passage').tap()
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString().trim())).toBe(quote)
    await button(page, 'Highlight').tap()
    await expect(actions(page).getByText('Marked')).toBeInViewport({ ratio: 1 })
    for (const label of ['Create flashcard', 'Add comment', 'Create main note', 'Flag for Inbox'])
      await expect(button(page, label)).toBeInViewport({ ratio: 1 })
    await button(page, 'Create flashcard').tap()
    await expect(field(page, 'Back')).toHaveValue(quote)
    await field(page, 'Front').fill(question)
    await button(page, 'Save flashcard').tap()
    await expect(button(page, 'Practice saved flashcard')).toBeVisible()
    await page.setViewportSize({ width: 1280, height: 768 })
    await checkSource(page, 'card')
  })
})
