import type { Locator, Page } from '@playwright/test'
import { expect, test } from './harness'
import { epubFixture, pdfFixture } from '../reader/fixtures'

test.describe.configure({ timeout: 60_000 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const area = (page: Page) => page.getByRole('region', { name: 'Reading area' })

async function load(page: Page, file: ReturnType<typeof epubFixture>) {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(file)
  await expect(area(page)).toBeVisible({ timeout: 15000 })
}

async function select(locator: Locator) {
  await locator.evaluate((node) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await expect(locator.page().getByRole('group', { name: 'Passage actions' })).toBeVisible()
}

async function highlightText(page: Page, kind: string) {
  return page.evaluate(
    (type) => [...(CSS.highlights.get('reader-' + type) || [])].map((range) => range.toString()),
    kind,
  )
}

test('reader imports a real EPUB, follows local references and restores a long chapter', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('unwanted.invalid')) requests.push(req.url())
  })
  await load(page, epubFixture())
  await expect(area(page).getByRole('heading', { name: 'The clearing' })).toBeVisible()
  await expect(page.getByText('Field Notes', { exact: true })).toBeVisible()
  await expect(page.getByText('Lumen Test')).toBeVisible()
  await expect
    .poll(() =>
      page.getByAltText('Embedded image').evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBe(1)
  await expect(
    area(page).locator(
      'script, iframe, style, a[href], [onerror], [onclick], foreignObject, annotation-xml',
    ),
  ).toHaveCount(0)
  await expect(area(page).locator('math mfrac')).toHaveText('ab')
  await expect(area(page).locator('svg circle')).toHaveAttribute('fill', '#888')
  expect(requests).toEqual([])
  expect(await page.title()).not.toContain('external code executed')
  await button(page, 'Follow the clouds').click()
  await expect(page.getByText('Cumulus clouds')).toBeInViewport()
  await expect(page.getByLabel('Jump to section')).toHaveValue('2')
  await expect(button(page, 'Mark book as read')).toBeDisabled()
  await page.reload()
  await expect(page.getByText('Cumulus clouds')).toBeInViewport()
  await page.keyboard.press('f')
  await page.getByRole('searchbox', { name: 'Find in book' }).fill('visible after dusk')
  await expect(page.getByText('1 match', { exact: true })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(area(page).getByRole('heading', { name: 'The clearing' })).toBeVisible()
  await expect.poll(() => highlightText(page, 'target')).toEqual(['visible after dusk'])
  await page.getByRole('searchbox', { name: 'Find in book' }).fill('movement')
  await expect(page.getByText('65 matches', { exact: true })).toBeVisible()
  await page.keyboard.press('Shift+Enter')
  await expect(page.getByText('65 of 65 matches')).toBeVisible()
  await expect(area(page).getByText('Cumulus clouds')).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByText('1 of 65 matches')).toBeVisible()
  await expect(area(page).getByRole('heading', { name: 'After dark' })).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('searchbox')).toHaveCount(0)
})

test('EPUB selection supports in-context recall and source-linked notes and cards', async ({ page }) => {
  await load(page, epubFixture())
  const quote = 'Stars are visible after dusk.'
  const text = area(page).locator('p').first()
  await expect(text).toHaveText(quote)
  await select(text)
  await button(page, 'Highlight in green').click()
  await expect.poll(() => highlightText(page, 'green')).toEqual([quote])
  await page.keyboard.press('r')
  await expect.poll(() => highlightText(page, 'mask')).toEqual([quote])
  await text.click({ position: { x: 10, y: 12 } })
  await expect.poll(() => highlightText(page, 'green')).toEqual([quote])
  await button(page, 'Margin').click()
  await button(page, 'Edit reference entry').click()
  await expect(page.locator('.source-quote p')).toHaveText(quote)
  const observation = 'At dusk, a darker sky reveals the stars.'
  await page.getByRole('dialog').getByLabel('Topics', { exact: true }).fill('#visibility #daylight')
  await page.getByLabel('Comment', { exact: true }).fill(observation)
  await page.keyboard.press('Control+Enter')
  const note = page.locator('.reader-linked').filter({ hasText: observation })
  await note.click()
  await page.locator('.source-quote button').click()
  await expect.poll(() => highlightText(page, 'target')).toEqual([quote])
  await select(text)
  await page.keyboard.press('c')
  const back = page.getByRole('textbox', { name: 'Back', exact: true })
  await expect(back).toHaveValue(quote)
  await expect(page.locator('.lc-form-source span')).toHaveAttribute('title', quote)
  await page.getByRole('textbox', { name: 'Front', exact: true }).fill('When does the sky darken?')
  await button(page, 'Save flashcard').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Margin').click()
  await button(page, 'Review removal of reference entry').click()
  await expect(button(page, 'Delete reference entry and highlight')).toBeDisabled()
  await button(page, 'Hide highlight color').click()
  await expect.poll(() => highlightText(page, 'green')).toEqual([])
  await expect(note).toBeVisible()
})

test('reader imports a PDF, retains highlights across zoom and reload, handles scanned pages', async ({
  page,
}) => {
  await load(page, pdfFixture())
  const quote = 'First page with selectable text.'
  await expect(page.getByText('Recall reader', { exact: true })).toBeVisible()
  await expect(area(page).locator('canvas')).toBeVisible()
  const text = area(page).getByText(quote)
  await select(text)
  await page.keyboard.press('Shift+h')
  await expect.poll(() => highlightText(page, 'yellow')).toEqual([quote])
  await page.keyboard.press('a')
  await button(page, 'Zoom in').click()
  await expect(page.getByText('110%')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => highlightText(page, 'yellow')).toEqual([quote])
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('Another chance to remember.')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText(/no selectable text/)).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Jump to page')).toHaveValue('3')
  await button(page, 'Margin').click()
  await page.locator('.reader-passage').click()
  await expect(text).toBeVisible()
  await expect.poll(() => highlightText(page, 'yellow')).toEqual([quote])
  await button(page, 'Close panel').click()
  await page.keyboard.press('r')
  await expect.poll(() => highlightText(page, 'mask')).toEqual([quote])
  await page.keyboard.press('Space')
  await expect.poll(() => highlightText(page, 'mask')).toEqual([])
})

test('invalid files leave the import dialog usable', async ({ page }) => {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  const input = page.getByLabel('Import book file')
  await input.setInputFiles({
    name: 'bad.epub',
    mimeType: 'application/epub+zip',
    buffer: Buffer.from('not a book'),
  })
  await expect(page.getByText(/Could not open this EPUB/)).toBeVisible()
  await input.setInputFiles({
    name: 'bad.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('not a PDF'),
  })
  await expect(page.getByText(/Could not read this PDF/)).toBeVisible()
  await input.setInputFiles(epubFixture())
  await expect(area(page).getByRole('heading', { name: 'The clearing' })).toBeVisible()
})

test('narrow reader keeps selection tools and panels usable', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await load(page, epubFixture())
  await select(area(page).locator('p').first())
  await button(page, 'Highlight').click()
  await button(page, 'Margin').click()
  await expect(page.locator('.reader-passage')).toBeInViewport()
  await button(page, 'Close panel').click()
  await button(page, 'Reading preferences').click()
  await button(page, 'Night').click()
  await button(page, 'Larger text').click()
  await expect(page.getByText('21 px')).toBeVisible()
  await button(page, 'Close preferences').click()
  await expect(page.locator('.reader')).toHaveAttribute('data-theme', 'night')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('reader focus and named bookmarks keep two positions within a single section', async ({ page }) => {
  await load(page, epubFixture())
  await button(page, 'Focus reader').click()
  await expect(page.getByRole('navigation', { name: 'Workspace' })).not.toBeVisible()
  await expect(button(page, 'Exit focus')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Focus reader')).toBeVisible()
  await page.keyboard.press('z')
  await expect(button(page, 'Exit focus')).toBeVisible()
  await button(page, 'Next section').click()
  await expect(area(page).getByRole('heading', { name: 'After dark' })).toBeInViewport()
  await page.keyboard.press('b')
  await expect(button(page, 'Remove bookmark')).toBeVisible()
  await area(page).evaluate((el) => (el.scrollTop = el.scrollHeight))
  await expect(area(page).getByText('Cumulus clouds')).toBeInViewport()
  await expect(button(page, 'Add bookmark')).toBeVisible()
  await button(page, 'Add bookmark').click()
  await page.keyboard.press('Shift+b')
  await expect(page.getByRole('heading', { name: 'Bookmarks' })).toBeVisible()
  await page.getByRole('button', { name: 'Rename bookmark' }).nth(1).click()
  await page.getByLabel('Bookmark name', { exact: true }).fill('Final observation')
  await page.keyboard.press('Enter')
  await page.keyboard.press('1')
  await expect(area(page).getByRole('heading', { name: 'After dark' })).toBeInViewport()
  await page.reload()
  await button(page, 'Contents').click()
  await button(page, 'Bookmarks (2)').click()
  await page.getByText('Final observation').click()
  await expect(area(page).getByText('Cumulus clouds')).toBeInViewport()
  await button(page, 'Remove bookmark').click()
  await button(page, 'Contents').click()
  await expect(button(page, 'Bookmarks (1)')).toBeVisible()
})

test('PDF selections survive initial drawing and keyboard notes return to the cited line', async ({
  page,
}) => {
  // Deliberately select the first available span before waiting for canvas paint.
  // This catches the timing gap between PDF.js text and page readiness in WebKit.
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const span = document.querySelector('.reader-body .textLayer span')
      if (!span) return
      observer.disconnect()
      const range = document.createRange()
      range.selectNodeContents(span)
      const selection = window.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
    })
    observer.observe(document, { subtree: true, childList: true })
  })
  await load(page, pdfFixture())
  const actions = page.getByRole('group', { name: 'Passage actions' })
  await expect(actions).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(actions).toHaveCount(0)
  await page.keyboard.press('s')
  await expect(actions).toBeVisible()
  await expect(area(page)).toBeFocused()
  const selection = () => page.evaluate(() => window.getSelection()?.toString().trim())
  await expect.poll(selection).toBe('First page with selectable text.')
  await page.keyboard.press('Shift+ArrowDown')
  await expect.poll(selection).toMatch(/^First page with selectable text.\s*Letters become landmarks\.$/)
  await page.keyboard.press('ArrowUp')
  await expect.poll(selection).toBe('First page with selectable text.')
  await page.keyboard.press('ArrowDown')
  await expect.poll(selection).toBe('Letters become landmarks.')
  await page.keyboard.press('n')
  await expect(page.locator('.source-quote')).toContainText('Letters become landmarks.')
  await page.getByLabel('Comment', { exact: true }).fill('Visual cues on the page')
  await page.keyboard.press('Control+Enter')
  await button(page, 'Margin').press('Enter')
  await page.locator('.reader-linked').filter({ hasText: 'Visual cues on the page' }).press('Enter')
  await page.locator('.source-quote button').press('Enter')
  await expect.poll(() => highlightText(page, 'target')).toEqual(['Letters become landmarks.'])
  await expect(area(page)).toBeFocused()
})

const margin = (page: Page) => page.getByRole('form', { name: 'Margin comment' })
const writing = (page: Page) =>
  margin(page).getByRole('textbox', { name: 'Margin comment', exact: true })

test('margin writing keeps the original EPUB passage through page changes, panel closure and reload', async ({
  page,
}) => {
  await load(page, epubFixture())
  const quote = 'Stars are visible after dusk.'
  const idea = 'Contrast makes a dim light visible.'
  const body = writing(page)
  await select(area(page).locator('p').first())
  await page.keyboard.press('m')
  await expect(body).toBeFocused()
  await expect(margin(page)).toContainText(quote)
  await expect(area(page)).toBeInViewport()
  await body.fill(idea)
  await expect(margin(page)).toContainText('Draft · this tab')
  await body.press('Escape')
  await expect(area(page)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(area(page).getByRole('heading', { name: 'After dark' })).toBeInViewport()
  await expect(body).toHaveValue(idea)
  await expect(margin(page)).toContainText('Section 1')
  // A second selected passage must never replace an in-progress note.
  await select(area(page).locator('p').first())
  await page.keyboard.press('m')
  await expect(body).toBeFocused()
  await expect(margin(page)).toContainText(quote)
  await button(page, 'Close panel').click()
  await page.reload()
  await expect(page.getByLabel('Jump to section')).toHaveValue('2')
  await page.keyboard.press('m')
  await expect(body).toHaveValue(idea)
  await expect(margin(page)).toContainText('Section 1')
  await expect(page.locator('.reader-linked')).toHaveCount(0)
  await body.press('Control+Enter')
  await expect(body).toHaveValue('')
  await expect(margin(page)).toContainText('Section 2')
  await expect(margin(page)).not.toContainText('Draft')
  await page.reload()
  await button(page, 'Margin').click()
  const saved = page.locator('.reader-linked')
  await expect(saved).toHaveCount(1)
  await expect(page.locator('.reader-quote')).toContainText('Section 1')
  await expect(saved).toContainText(idea)
  await saved.click()
  await expect(page.locator('.source-quote')).toContainText(quote)
  await page.locator('.source-quote button').click()
  await expect.poll(() => highlightText(page, 'target')).toEqual([quote])
})

test('margin and full editor share one draft, preserving fields and ending it only when saved', async ({
  page,
}) => {
  await load(page, epubFixture())
  await button(page, 'Margin').click()
  const body = writing(page)
  const idea = 'An observation about the horizon'
  await body.fill(idea)
  await body.press('Escape')
  await expect(area(page)).toBeFocused()
  await select(area(page).locator('p').first())
  await page.keyboard.press('m')
  await expect(margin(page)).toContainText('Stars are visible after dusk.')
  await button(page, 'Remove quoted passage').click()
  await expect(body).toHaveValue(idea)
  await button(page, 'Full editor').click()
  const dialog = page.getByRole('dialog')
  const fullComment = dialog.getByLabel('Comment', { exact: true })
  await expect(fullComment).toHaveValue(idea)
  await expect(fullComment).toBeFocused()
  await dialog.getByLabel('Topics', { exact: true }).fill('Weather, #Evening #WEATHER')
  await expect(dialog.getByRole('button', { name: 'Link a note' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  const topics = margin(page).getByLabel('Topics', { exact: true })
  await expect(topics).toHaveValue('#weather #evening')
  const revision = idea + ' and the setting sun.'
  await body.fill(revision)
  await body.press('Meta+Enter')
  await expect(body).toHaveValue('')
  await expect(topics).toHaveValue('')
  await expect(page.locator('.reader-linked')).toHaveCount(1)
  await expect(page.locator('.reader-linked')).toContainText(revision)
  // Two observations can have identical words without being the same entry.
  await body.fill(revision)
  await topics.fill('#twilight')
  await expect(margin(page).getByRole('button', { name: /^Save/ })).toBeEnabled()
  await button(page, 'Full editor').click()
  await expect(fullComment).toHaveValue(revision)
  await expect(dialog.getByLabel('Topics', { exact: true })).toHaveValue('#twilight')
  await button(page, 'Save reference entry').click()
  await expect(body).toHaveValue('')
  await expect(margin(page)).not.toContainText('Draft')
  await expect(page.locator('.reader-linked')).toHaveCount(2)
  const duplicates = page.locator('.reader-quote').filter({ hasText: revision })
  await expect(duplicates).toHaveCount(2)
  await duplicates.filter({ hasText: '#weather' }).locator('.reader-linked').click()
  const article = page.getByRole('article')
  for (const text of ['#weather', '#evening', revision]) await expect(article).toContainText(text)
  await expect(article).not.toContainText('#twilight')
})

test.describe('Touch', () => {
  test.use({ hasTouch: true })
  test('narrow PDF margin supports touch tools, a return to the quoted line and links in the comment', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 620 })
    await load(page, pdfFixture())
    const quote = 'Letters become landmarks.'
    await select(area(page).getByText(quote))
    const controls = page.getByRole('group', { name: 'Passage actions' })
    await expect(controls).toBeInViewport({ ratio: 1 })
    await button(page, 'Add comment').tap()
    const body = writing(page)
    await expect(body).toBeFocused()
    await body.fill('[[Feedback loops]] shape recognition.')
    await expect(margin(page)).toBeInViewport({ ratio: 1 })
    await expect(margin(page)).toContainText(quote)
    await body.press('Escape')
    await expect(area(page)).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(area(page).getByText('Another chance to remember.')).toBeVisible()
    await button(page, 'Margin').tap()
    await margin(page).getByRole('button', { name: 'Page 1' }).tap()
    await expect.poll(() => highlightText(page, 'target')).toEqual([quote])
    await button(page, 'Margin').tap()
    await margin(page).getByRole('button', { name: /^Save/ }).tap()
    await expect(body).toHaveValue('')
    await expect(page.locator('.reader-linked')).toContainText('Feedback loops')
    await expect(page.locator('.reader-linked')).toContainText('shape recognition.')
    await page.locator('.reader-linked').click()
    await expect(page.getByRole('article')).toContainText('Feedback loops')
    await expect(page.locator('.source-quote')).toContainText(quote)
  })
})

test('saved reader highlights launch Flow with their precise source', async ({ page }) => {
  await load(page, epubFixture())
  const quote = 'Stars are visible after dusk.'
  await select(area(page).locator('p').first())
  await button(page, 'Highlight').click()
  await button(page, 'Margin').click()
  await button(page, 'Study in Flow').click()
  await expect(page.locator('.flow-reading')).toContainText(quote)
  await button(page, 'Read in Field Notes').click()
  await expect.poll(() => highlightText(page, 'target')).toEqual([quote])
})

test('EPUB search separates compact blocks and keeps earlier citations on the right paragraph', async ({
  page,
}) => {
  await load(page, epubFixture())
  const chapter = area(page).locator('.reader-body')
  await expect(chapter).toContainText('The clearing Stars are visible after dusk.')
  await page.keyboard.press('Control+k')
  const search = page.getByRole('textbox', { name: 'Search workspace' })
  await search.fill('clearing stars')
  await search.press('Control+Enter')
  await expect(page.getByRole('dialog').locator('mark')).toHaveText('clearing Stars')
  await search.press('Enter')
  await expect.poll(() => highlightText(page, 'target')).toEqual(['clearing\nStars'])

  await button(page, 'Next section').click()
  await expect(chapter.locator('p')).toHaveCount(66)
  await expect(chapter).toContainText('Cumulus clouds Rain in the distance.')
  // Simulate a pre-separator source in the middle of 65 identical paragraphs.
  // The original XHTML has no whitespace between the repeated paragraphs.
  const index = 47
  await chapter.evaluate((root, index) => {
    const paragraphs = root.querySelectorAll('p')
    const quote = paragraphs[index].textContent!
    const start = root.textContent!.indexOf(quote) + index * quote.length
    const bookId = decodeURIComponent(location.hash.split('/')[1])
    const target = { bookId, page: 2, quote, start, end: start + quote.length }
    history.replaceState({ ...history.state, target }, '')
  }, index)
  await page.reload()
  await expect
    .poll(() =>
      chapter.evaluate((root) => {
        const [range] = CSS.highlights.get('reader-target') || []
        const paragraphs = [...root.querySelectorAll('p')]
        return range
          ? paragraphs.findIndex(
              (p) => p.contains(range.startContainer) && p.contains(range.endContainer),
            )
          : -1
      }),
    )
    .toBe(index)
})
