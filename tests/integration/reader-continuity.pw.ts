import type { Page } from '@playwright/test'
import { pdfFixture } from '../reader/fixtures'
import { dailyTitle, longEpub } from '../reader/longBook'
import { expect, test } from './harness'
import { downloadBackup } from './download'

test.describe.configure({ timeout: 110_000 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const area = (page: Page) => page.getByRole('region', { name: 'Reading area' })
const preview = (page: Page) => page.getByRole('region', { name: 'Citation preview' })
const position = (page: Page) =>
  area(page).evaluate((el) => el.scrollTop / (el.scrollHeight - el.clientHeight))
const citation = (page: Page) =>
  page.locator('.source-quote button, .note-sources .source-details > .row:first-child button').first()
const ready = (page: Page) => expect(button(page, 'Select text')).toBeEnabled({ timeout: 15_000 })
const question = 'How would you distribute three practice attempts for a test next month?'

async function openBook(page: Page, file: ReturnType<typeof pdfFixture>) {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(file)
  await ready(page)
}

async function addComment(page: Page, comment: string) {
  await page.keyboard.press('n')
  await page.getByLabel('Comment', { exact: true }).fill(comment)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Reference entry saved', { exact: true })).toBeVisible()
}

async function inspectComment(page: Page, comment: string) {
  await button(page, 'Margin').click()
  await page.locator('.reader-linked').filter({ hasText: comment }).click()
  await expect(page.getByRole('article')).toContainText(comment)
  await citation(page).click()
  await expect(preview(page)).toBeVisible()
  await ready(page)
}

async function moveInFirstSection(page: Page, value: number) {
  await area(page).evaluate((el, f) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * f), value)
  await expect.poll(() => position(page)).toBeCloseTo(value, 2)
  // The progress bar follows the visible place in this two-section book.
  await expect
    .poll(() => page.locator('.reader-progress i').evaluate((el) => parseFloat(el.style.width) / 50))
    .toBeCloseTo(value, 2)
}

async function noPreview(page: Page) {
  await expect(preview(page)).toHaveCount(0)
  await expect(button(page, 'Read from here')).toHaveCount(0)
}

test('checking a source returns to the same revealed scheduled card and leaves Continue reading at section four', async ({
  page,
}) => {
  await page.goto('/#cards')
  await page.getByRole('textbox', { name: 'Search flashcards' }).fill(question)
  await page.getByRole('button', { name: /How would you distribute/ }).click()
  await button(page, 'Review flashcard').click()
  const review = page.getByRole('region', { name: 'Review', exact: true })
  const prompt = review.getByRole('heading', { name: question })
  await expect(prompt).toBeVisible()
  await page.keyboard.press('t')
  const answer = page.getByRole('textbox', { name: 'Your answer' })
  await answer.fill('Separate the sessions.')
  await answer.press('Enter')
  const source = review.getByRole('button', { name: /The Art of Memory.*§ 2/ })
  await source.click()
  await expect(preview(page)).toContainText('Saved at section 4 · 60%')
  await expect(area(page).getByRole('heading', { name: 'The spacing effect' })).toBeVisible()
  await page.goBack()
  await expect(prompt).toBeVisible()
  await expect(review.getByText('Separate the sessions.')).toBeVisible()
  await expect(review.getByRole('button', { name: /Good/ })).toBeVisible()
  await source.click()
  await expect(area(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(review.getByText('Separate the sessions.')).toBeVisible()
  await page.keyboard.press('3')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await button(page, 'Done').click()
  await expect(page.getByRole('heading', { name: 'Flashcards' })).toBeVisible()
  await page.goto('/')
  const book = page.getByRole('button', { name: /The Art of Memory/ })
  await expect(book).toContainText('60%')
  await book.click()
  await expect(area(page).getByRole('heading', { name: 'Fluency and familiarity' })).toBeVisible()
  await noPreview(page)
})

test('exporting immediately after a scroll includes the latest reading position', async ({ page }) => {
  await openBook(page, longEpub())
  // Hold the normal debounce timer so a slow test run cannot mask a missing
  // flush when Settings opens. Only this scroll is pending.
  await area(page).evaluate((el) => {
    const original = window.setTimeout
    window.setTimeout = new Proxy(original, {
      apply(timer, receiver, args) {
        if (args[1] === 240) args[1] = 60_000
        return Reflect.apply(timer, receiver, args)
      },
    })
    el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.62
    el.dispatchEvent(new Event('scroll'))
    window.setTimeout = original
  })
  const actual = await position(page)
  expect(actual).toBeCloseTo(0.62, 2)
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.books.find((b) => b.title === dailyTitle)?.fraction).toBeCloseTo(actual, 3)
})

test('a long EPUB keeps its original fraction through scroll, bookmark and reload until explicitly adopted', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
  await openBook(page, longEpub())
  const comment = 'Ice coverage'
  await moveInFirstSection(page, 0.25)
  await addComment(page, comment)
  await moveInFirstSection(page, 0.84)
  await inspectComment(page, comment)
  await expect.poll(() => position(page)).toBeCloseTo(0.25, 2)
  await expect(preview(page)).toContainText('Saved at section 1 · 42%')
  const adopt = button(page, 'Read from here')
  await expect(adopt).toBeInViewport({ ratio: 1 })
  expect(await preview(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await moveInFirstSection(page, 0.59)
  await button(page, 'Add bookmark').click()
  await expect(button(page, 'Remove bookmark')).toBeVisible()
  await expect(preview(page)).toContainText('Saved at section 1 · 42%')
  await page.reload()
  await ready(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.25, 2)
  await expect(preview(page)).toContainText('Saved at section 1 · 42%')
  await moveInFirstSection(page, 0.38)
  await button(page, 'Close reader').click()
  await expect(citation(page)).toBeVisible()
  await page.goto('/#library')
  await page
    .getByRole('button', { name: new RegExp(dailyTitle) })
    .first()
    .click()
  await ready(page)
  await noPreview(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.84, 2)
  await inspectComment(page, comment)
  await moveInFirstSection(page, 0.67)
  await page.keyboard.press('Shift+r')
  await noPreview(page)
  await expect(area(page)).toBeFocused()
  await page.reload()
  await ready(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.67, 2)
  await inspectComment(page, comment)
  await page.keyboard.press('1')
  await noPreview(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.59, 2)
  await page.reload()
  await ready(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.59, 2)
})

test('a PDF citation survives zoom without moving the saved page, then Read from here resumes normal tracking', async ({
  page,
}) => {
  await openBook(page, pdfFixture())
  const comment = 'Visual cues'
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await addComment(page, comment)
  await button(page, 'Next page').click()
  await button(page, 'Next page').click()
  await expect(button(page, 'Read text from scan')).toBeVisible()
  await inspectComment(page, comment)
  await expect(preview(page)).toContainText('Saved at page 3')
  await expect(page.getByLabel('Jump to page')).toHaveValue('1')
  await button(page, 'Reading preferences').click()
  await button(page, 'Zoom in').click()
  await button(page, 'Close preferences').click()
  await ready(page)
  await area(page).evaluate((el) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.46))
  await expect.poll(() => position(page)).toBeCloseTo(0.46, 2)
  await button(page, 'Close reader').click()
  await citation(page).click()
  await expect(preview(page)).toContainText('Saved at page 3')
  await ready(page)
  await area(page).evaluate((el) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.31))
  await button(page, 'Read from here').click()
  await noPreview(page)
  await page.reload()
  await ready(page)
  await expect(page.getByLabel('Jump to page')).toHaveValue('1')
  await expect.poll(() => position(page)).toBeCloseTo(0.31, 2)
  await area(page).evaluate((el) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.79))
  await expect
    .poll(() =>
      page.locator('.reader-progress i').evaluate((el) => (parseFloat(el.style.width) * 3) / 100),
    )
    .toBeCloseTo(0.79, 2)
  await page.reload()
  await ready(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.79, 2)
})

test('turns, contents and Find results in a citation become ordinary reading positions', async ({
  page,
}) => {
  const source = async () => {
    await page.goto('/#notes/idea-1')
    await citation(page).click()
    await expect(preview(page)).toBeVisible()
    await ready(page)
  }
  const at = async (name: string) => {
    await expect(area(page).getByRole('heading', { name })).toBeVisible()
    await noPreview(page)
    await page.reload()
    await expect(area(page).getByRole('heading', { name })).toBeVisible()
    await noPreview(page)
  }
  await source()
  await button(page, 'Next section').click()
  await at('Retrieval cues')
  await source()
  await button(page, 'Contents').click()
  await page.getByRole('button', { name: /Interleaved practice/ }).click()
  await at('Interleaved practice')
  await source()
  await button(page, 'Find in book').click()
  const find = page.getByRole('searchbox', { name: 'Find in book' })
  await find.fill('musician')
  await find.press('Enter')
  await at('Fluency and familiarity')
})

test('Studio, Atlas notes and Flow protect a reading place while workspace passage search opens normally', async ({
  page,
}) => {
  const saved = async () => {
    await expect(preview(page)).toContainText('Saved at section 4 · 60%')
    await expect(area(page).getByRole('heading', { name: 'The spacing effect' })).toBeVisible()
    await button(page, 'Close reader').click()
  }
  await page.goto('/#studio')
  await page.locator('.studio-item').filter({ hasText: 'The spacing effect' }).click()
  await button(page, 'Read in context').click()
  await saved()
  await expect(page.getByRole('heading', { name: 'What makes a memory last?' })).toBeVisible()
  await page.goto('/#atlas/idea-1')
  await button(page, 'Open main note').click()
  await citation(page).click()
  await saved()
  await page.getByRole('button', { name: 'Study in Flow' }).click()
  await expect(page.getByRole('heading', { name: 'What will you remember?' })).toBeVisible()
  await page.keyboard.press('Space')
  const read = button(page, 'Read in The Art of Memory')
  await read.click()
  await saved()
  await expect(read).toBeVisible()
  await page.keyboard.press('Control+k')
  const search = page.getByRole('textbox', { name: 'Search workspace' })
  await search.fill('A useful cue narrows')
  await search.press('Control+Enter')
  await expect(page.getByText('1 matching page', { exact: true })).toBeVisible()
  await search.press('Enter')
  await expect(area(page).getByRole('heading', { name: 'Retrieval cues' })).toBeVisible()
  await noPreview(page)
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Desk', exact: true })
    .click()
  await expect(page.getByRole('button', { name: /The Art of Memory/ })).toContainText('40%')
})
