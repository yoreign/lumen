import { fromHighlight } from '../../src/passages'
import type { Page } from '@playwright/test'
import { epubFixture } from '../reader/fixtures'
import { downloadBackup } from './download'
import { expect, test } from './harness'

test.describe.configure({ timeout: 100_000 })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const box = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const notebook = (p: Page) => p.getByRole('region', { name: 'Reference note' })
const find = (p: Page) => notebook(p).getByRole('searchbox')

async function open(page: Page, book: string) {
  await button(page, 'Open reference note').click()
  await expect(notebook(page).getByRole('heading', { name: book })).toBeVisible()
  await expect(notebook(page)).toBeVisible()
}

test('one saved highlight supplies a fact, a reference and a linked main claim with the same citation', async ({
  page,
}) => {
  const quote = 'Stars are visible after dusk.'
  const gloss = 'A dark sky increases the contrast between a star and its surroundings.'
  const main = 'A change of background can reveal a constant signal'
  const fact = 'When does the field guide say stars become visible?'
  const question = 'How does the changing sky affect the contrast of a star?'
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(epubFixture())
  await expect(button(page, 'Select text')).toBeEnabled()
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString().trim())).toBe(quote)
  await page.keyboard.press('Shift+h')
  await expect(button(page, 'Hide highlights')).toBeVisible()
  // A notebook action must cite the row even when the reader is on another section.
  await button(page, 'Next section').click()
  await expect(page.getByRole('heading', { name: 'After dark' })).toBeVisible()
  await button(page, 'Margin').click()
  await open(page, 'Field Notes')
  await find(page).press('ArrowDown')
  const highlight = notebook(page).getByRole('button', { name: quote, exact: true })
  await expect(highlight).toBeFocused()
  await expect(notebook(page).getByRole('button', { name: 'Add comment' })).toBeVisible()
  await page.keyboard.press('c')
  await expect(box(page, 'Back')).toHaveValue(quote)
  await box(page, 'Front').fill(fact)
  await box(page, 'Front').press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()

  await open(page, 'Field Notes')
  await highlight.press('n')
  await expect(box(page, 'Comment')).toBeFocused()
  await expect(page.locator('.source-quote p')).toHaveText(quote)
  await page.getByRole('dialog').getByLabel('Topics', { exact: true }).fill('#starlight #contrast')
  await box(page, 'Comment').fill(gloss)
  await box(page, 'Comment').press('Control+Enter')
  const reference = page.locator('.reader-linked').filter({ hasText: gloss })
  await expect(reference).toContainText(gloss)
  await reference.press('c')
  await expect(box(page, 'Back')).toHaveValue(gloss)
  await expect(page.locator('.lc-form-source span')).toHaveAttribute('title', quote)
  await box(page, 'Front').fill(question)
  await box(page, 'Front').press('Control+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await open(page, 'Field Notes')
  await button(page, 'Reference entries 1').click()
  const row = notebook(page).getByRole('listitem')
  await expect(row).toContainText('Reference entry')
  await expect(row).toContainText('#starlight #contrast')
  await expect(row).toContainText(gloss)
  await row.locator('[data-bn-open]').filter({ hasText: quote }).press('x')
  await expect(page.getByRole('heading', { name: 'Create main note' })).toBeVisible()
  await expect(page.getByRole('dialog')).toContainText(gloss)
  await expect(page.getByRole('dialog')).toContainText(quote)
  await expect(box(page, 'Note')).toHaveValue('')
  await box(page, 'Note title').fill(main)
  await box(page, 'Note').fill('At dusk, contrast can change even if the star emits the same light.')
  await box(page, 'Note').press('Control+Enter')
  await expect(page.locator('.reader-linked').filter({ hasText: main })).toContainText('Main note')
  // Choosing a fresh section 2 passage from the keyboard takes precedence
  // over the old section 1 notebook button that can still hold focus.
  await reference.focus()
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  const selected = 'Follow the movement of a single cloud above the horizon.'
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString().trim())).toBe(selected)
  await page.keyboard.press('p')
  await expect(page.getByRole('region', { name: 'Selected material' })).toContainText(selected)
  await page.keyboard.press('Escape')
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const source = fromHighlight(data.highlights.find((h) => h.quote === quote)!)
  expect(source).toMatchObject({
    page: 1,
    start: expect.any(Number),
    end: expect.any(Number),
    quote,
    highlightId: expect.any(String),
  })
  const original = data.notes.find((n) => n.id === source.entryId)!
  const claim = data.notes.find((n) => n.title === main)!
  expect(original).toMatchObject({ role: 'reference', body: gloss, tags: ['starlight', 'contrast'] })
  expect(original.source).toEqual(source)
  expect(claim.sources).toEqual([original.source])
  expect(claim.links).not.toContain(original.id)
  expect(claim.source).toEqual(source)
  expect(data.cards.find((c) => c.front === fact)).toMatchObject({
    back: quote,
    source,
    deck: 'Field Notes',
  })
  expect(data.cards.find((c) => c.front === question)).toMatchObject({
    back: gloss,
    source,
  })
})

test.describe('night phone notebook', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 660 } })

  test('keeps row shortcuts local, supports touch and opens book recall', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
    await page.goto('/#reader/guide-1')
    await expect(button(page, 'Select text')).toBeVisible()
    await button(page, 'Margin').tap()
    await box(page, 'Topics').fill('#heat #feedback')
    const margin = box(page, 'Margin comment')
    await margin.pressSequentially('cpxnjk')
    await expect(margin).toHaveValue('cpxnjk')
    const observation = 'Adding heat twice can make the final water too hot.'
    await margin.fill(observation)
    await margin.press('Control+Enter')
    const reference = page.locator('.reader-linked').filter({ hasText: observation })
    const main = page.locator('.reader-linked').filter({ hasText: 'Delays in a system' })
    await reference.press('j')
    await expect(main).toBeFocused()
    await page.keyboard.press('k')
    await expect(reference).toBeFocused()
    await page.keyboard.press('p')
    await expect(page.getByRole('region', { name: 'Selected material' })).toContainText(observation)
    await page.keyboard.press('Escape')
    const saved = page.locator('.reader-quote').filter({ hasText: observation })
    await saved.getByRole('button', { name: 'Create main note' }).tap()
    await expect(page.getByRole('dialog')).toContainText(observation)
    await page.keyboard.press('Escape')
    await open(page, 'Living Systems')
    await find(page).pressSequentially('cpxnjk')
    await expect(find(page)).toHaveValue('cpxnjk')
    await find(page).fill('Delays in a system')
    await notebook(page)
      .getByRole('button', { name: /^Main notes/ })
      .click()
    const entry = notebook(page)
      .locator('li[data-kind="note"]')
      .filter({ hasText: 'Delays in a system' })
    await expect(entry).toContainText('Main note')
    await expect(notebook(page).getByRole('button', { name: 'Recall book' })).toBeInViewport()
    expect(
      await page
        .locator('.reader-panel,.book-notebook,.bn-list,.bn-footer,.book-row-actions')
        .evaluateAll((nodes) =>
          nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className),
        ),
    ).toEqual([])
    await entry.getByRole('button', { name: 'Extract idea' }).tap()
    await expect(page.getByRole('heading', { name: 'Extract an idea' })).toBeVisible()
    await page.keyboard.press('Escape')
    await open(page, 'Living Systems')
    await button(page, 'Recall book').tap()
    await expect(box(page, 'Your explanation from memory')).toBeVisible()
  })
})
