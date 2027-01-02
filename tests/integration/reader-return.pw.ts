import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { longEpub } from '../reader/longBook'
import { pdfFixture } from '../reader/fixtures'
import { expect, openWorkspace, test } from './harness'

const ready = (page: Page) => expect(page.getByRole('button', { name: 'Select text' })).toBeEnabled()
const area = (page: Page) => page.getByRole('region', { name: 'Reading area' })
const position = (page: Page) =>
  area(page).evaluate((el) => el.scrollTop / (el.scrollHeight - el.clientHeight))
const jump = async (page: Page) => {
  await page.keyboard.press('g')
  await page.keyboard.press('l')
}
async function importBook(page: Page, file: ReturnType<typeof pdfFixture>) {
  await page.goto('/#library')
  await page.getByRole('button', { name: 'Import book', exact: true }).click()
  await page.getByLabel('Import book file').setInputFiles(file)
  await ready(page)
}

test('Library resumes the reading position through a reference entry, Flow, Studio and a reload', async ({
  page,
}) => {
  await importBook(page, longEpub())
  const book = page.url()
  const comment = 'Reading through the season'
  await area(page).evaluate((el) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.57))
  await page.keyboard.press('m')
  const writing = page.getByRole('textbox', { name: 'Margin comment', exact: true })
  await writing.fill(comment)
  await writing.press('Control+Enter')
  await page.locator('.reader-linked').filter({ hasText: comment }).click()
  await expect(page.getByRole('article')).toContainText(comment)
  await openWorkspace(page, 'Library')
  await expect(page).toHaveURL(book)
  await ready(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.57, 2)
  // Leave before the debounced scroll writer fires.
  await area(page).evaluate((el) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.77
    el.dispatchEvent(new Event('scroll'))
  })
  await openWorkspace(page, 'Flow')
  await expect(page).toHaveURL(/#flow$/)
  await jump(page)
  await ready(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.77, 2)
  await openWorkspace(page, 'Studio')
  await expect(page).toHaveURL(/#studio$/)
  await page.reload()
  await openWorkspace(page, 'Library')
  await expect(page).toHaveURL(book)
  await ready(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.77, 2)
  await openWorkspace(page, 'Library')
  await expect(page).toHaveURL(/#library$/)
  await openWorkspace(page, 'Desk')
  await jump(page)
  await expect(page).toHaveURL(/#library$/)
})

test('opening Margin or leaving the reader before a scroll event keeps the physical position', async ({
  page,
}) => {
  await importBook(page, longEpub())
  // A browser may deliver scroll only on its next animation frame. Send
  // both actions in the same task, while the browser still owes that event.
  await area(page).evaluate((el) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.43
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true, cancelable: true }))
  })
  await expect(page.getByRole('form', { name: 'Margin comment' })).toBeVisible()
  await expect.poll(() => position(page)).toBeCloseTo(0.43, 2)
  const flow = page.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name: 'Flow' })
  await flow.evaluate((button) => {
    const reader = document.querySelector('.reader-scroll')!
    reader.scrollTop = (reader.scrollHeight - reader.clientHeight) * 0.72
    ;(button as HTMLButtonElement).click()
  })
  await expect(page).toHaveURL(/#flow$/)
  await openWorkspace(page, 'Library')
  await ready(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.72, 2)
})

test('checking another book leaves Library alone until the preview becomes reading', async ({
  page,
}) => {
  await page.goto('/#reader/guide-1')
  await ready(page)
  const preview = async () => {
    await page.goto('/#notes/idea-1')
    await page
      .locator('.source-quote button, .note-sources .source-details > .row:first-child button')
      .first()
      .click()
    await expect(page.getByRole('region', { name: 'Citation preview' })).toBeVisible()
    await ready(page)
  }
  await preview()
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/#notes\/idea-1$/)
  await openWorkspace(page, 'Library')
  await expect(page).toHaveURL(/#reader\/guide-1$/)
  await preview()
  await openWorkspace(page, 'Library')
  await expect(page).toHaveURL(/#reader\/guide-1$/)
  await preview()
  await page.keyboard.press('l')
  await expect(page.getByRole('heading', { name: 'Retrieval cues' })).toBeVisible()
  await openWorkspace(page, 'Studio')
  await jump(page)
  await expect(page.getByRole('heading', { name: 'Retrieval cues' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Citation preview' })).toHaveCount(0)
})

test('the Library startup preference resumes the book but a direct shelf link still opens all books', async ({
  page,
}) => {
  await page.goto('/#reader/guide-0')
  await ready(page)
  await openWorkspace(page, 'Desk')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Open Lumen to').selectOption('library')
  await page.keyboard.press('Escape')
  const reopened = await page.context().newPage()
  await reopened.goto('/')
  await ready(reopened)
  await expect(reopened.getByRole('heading', { name: 'Fluency and familiarity' })).toBeVisible()
  await reopened.goto('/#library')
  await expect(reopened.getByRole('heading', { name: 'Library', exact: true })).toBeVisible()
  await reopened.close()
  const shelves = await page.context().newPage()
  await shelves.goto('/')
  await expect(shelves.getByRole('heading', { name: 'Library', exact: true })).toBeVisible()
  await shelves.close()
})

test('a missing last book falls back to all books, and closing a reader releases it', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('lumen-reading-book', 'missing-book'))
  await page.goto('/')
  await openWorkspace(page, 'Library')
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible()
  await page.locator('#book-guide-1').click()
  await ready(page)
  await page.getByRole('button', { name: 'Close reader' }).click()
  await expect(page).toHaveURL(/#library$/)
  await openWorkspace(page, 'Flow')
  await openWorkspace(page, 'Library')
  await expect(page).toHaveURL(/#library$/)
})

test('h and l turn PDF pages with selections, never create a highlight or citation', async ({
  page,
}) => {
  await importBook(page, pdfFixture())
  const picker = page.getByLabel('Jump to page')
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('l')
  await expect(picker).toHaveValue('2')
  await ready(page)
  await page.keyboard.press('s')
  await page.keyboard.press('h')
  await expect(picker).toHaveValue('1')
  await ready(page)
  await expect(page.getByRole('button', { name: 'Hide highlights' })).toHaveCount(0)
  await page.keyboard.press('h')
  await expect(picker).toHaveValue('1')
  await picker.focus()
  await picker.press('l')
  await expect(picker).toHaveValue('l')
  await picker.press('Escape')
  await picker.press('Enter')
  await page.keyboard.press('l')
  await expect(picker).toHaveValue('2')
  await openWorkspace(page, 'Desk')
  await openWorkspace(page, 'Library')
  await expect(picker).toHaveValue('2')
})

test('the reader cheat sheet keeps a selection ready for a shifted shortcut', async ({ page }) => {
  await page.goto('/#reader/guide-1')
  await ready(page)
  await page.keyboard.press('s')
  await page.keyboard.press('ArrowDown')
  const selected = () => page.evaluate(() => window.getSelection()?.toString().trim())
  await expect.poll(selected).toContain('A delayed response')
  await page.keyboard.press('?')
  const help = page.getByRole('dialog')
  for (const key of ['h / l', 'j / k', 'Shift + H', 'Shift + L'])
    await expect(help.getByText(key, { exact: true })).toBeInViewport({ ratio: 1 })
  const { violations } = await new AxeBuilder({ page })
    .include('dialog')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze()
  expect(violations).toEqual([])
  const search = help.getByLabel('Find a shortcut')
  await search.fill('Shift+H')
  await expect(help.getByText('Highlight and save a reference entry')).toBeVisible()
  await search.fill('+')
  await expect(help.getByText('Join passages')).toBeVisible()
  await expect(help.getByText('Highlight and save a reference entry')).toHaveCount(0)
  await search.fill('')
  await help.getByText('More reading shortcuts').click()
  await page.keyboard.press('?')
  await expect(help).toHaveCount(0)
  await expect.poll(selected).toContain('A delayed response')
  await page.keyboard.press('Shift+h')
  await expect(page.getByText(/Saved to this book’s reference note/)).toBeVisible()
  await page.keyboard.press('m')
  const input = page.getByRole('textbox', { name: 'Margin comment', exact: true })
  await input.pressSequentially('Hh Ll j k ?')
  await expect(input).toHaveValue('Hh Ll j k ?')
  await expect(help).toHaveCount(0)
})
