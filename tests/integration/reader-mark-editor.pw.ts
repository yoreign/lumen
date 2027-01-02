import { AxeBuilder } from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { rejectWrite, withBlockedWrite } from './blocked'
import { downloadBackup } from './download'
import { expect, test } from './harness'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const form = (page: Page) => page.getByRole('form', { name: 'Margin comment' })
const body = (page: Page) => form(page).getByRole('textbox', { name: 'Margin comment', exact: true })
const row = (page: Page) => page.locator('.reader-quote')
const paint = (page: Page, name: string) =>
  page.evaluate(
    (key) => Array.from(CSS.highlights.get('reader-' + key) ?? [], (r) => r.toString()),
    name,
  )
const color = (name: string) => 'Highlight in ' + name
async function read(page: Page) {
  await page.goto('/#reader/guide-0')
  await expect(button(page, 'Select text')).toBeEnabled()
}
async function choose(page: Page, ...keys: string[]) {
  for (const key of keys) await page.keyboard.press(key)
}
async function selected(root: Locator, style: string, value?: string) {
  await expect(button(root, style)).toHaveAttribute('aria-pressed', 'true')
  await expect(
    root.getByRole('group', { name: 'Highlight style' }).locator('[aria-pressed=true]'),
  ).toHaveCount(1)
  const group = root.getByRole('group', { name: 'Highlight color' })
  await expect(group.getByRole('button')).toHaveCount(4)
  await expect(group.locator('[aria-pressed=true]')).toHaveCount(value ? 1 : 0)
  if (value) await expect(button(root, color(value))).toHaveAttribute('aria-pressed', 'true')
}

test('a marked comment previews both joined excerpts, discards cleanly, and saves as one edit', async ({
  page,
}) => {
  await read(page)
  const margin = form(page)
  await choose(page, 's', '+', 'ArrowDown', 'ArrowDown')
  await button(page, color('blue')).click()
  await button(page, 'Flag for Inbox').click()
  const ranges = await paint(page, 'blue')
  expect(ranges).toHaveLength(2)
  await button(page, 'Add comment').click()
  await selected(margin, 'Highlight', 'blue')
  await expect(button(margin, 'Save comment')).toBeDisabled()
  await body(page).fill('My first comparison')
  await body(page).press('Control+Enter')
  await expect(row(page)).toContainText('My first comparison')
  const id = await row(page).getAttribute('data-entry-id')
  await button(row(page), 'Edit comment').click()
  await selected(margin, 'Highlight', 'blue')
  await button(margin, 'Underline').click()
  await button(margin, color('red')).click()
  await selected(margin, 'Underline', 'red')
  await expect.poll(() => paint(page, 'underline-red')).toEqual(ranges)
  await expect.poll(() => paint(page, 'blue')).toEqual([])
  await expect(row(page)).toHaveAttribute('data-highlight', 'blue')
  await body(page).fill('Do not keep this')
  await button(margin, 'Discard edits').click()
  await expect.poll(() => paint(page, 'blue')).toEqual(ranges)
  await expect.poll(() => paint(page, 'underline-red')).toEqual([])
  await expect(row(page)).toContainText('My first comparison')
  await button(row(page), 'Edit comment').click()
  await selected(margin, 'Highlight', 'blue')
  await body(page).fill('My revised comparison')
  await button(margin, color('green')).click()
  await button(margin, 'Underline').click()
  await expect(body(page)).toHaveValue('My revised comparison')
  await selected(margin, 'Underline', 'green')
  const scan = await new AxeBuilder({ page })
    .include('.reader-margin')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(scan.violations).toEqual([])
  await button(margin, 'Save comment').click()
  await expect(row(page)).toHaveCount(1)
  await expect(row(page)).toHaveAttribute('data-entry-id', id!)
  await expect(row(page)).toContainText('My revised comparison')
  await expect(row(page)).toContainText('In Inbox')
  await expect(row(page)).toHaveAttribute('data-style', 'underline')
  await expect(page.getByText(/Comment saved/)).toBeVisible()
  await page.reload()
  await expect.poll(() => paint(page, 'underline-green')).toEqual(ranges)
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.highlights).toHaveLength(1)
  const [mark] = data.highlights
  expect(mark).toMatchObject({
    entryId: id,
    style: 'underline',
    color: 'green',
    quote: ranges.join(' … '),
  })
  expect(data.notes.find((n) => n.id === id)).toMatchObject({
    body: 'My revised comparison',
    flagged: true,
    source: { highlightId: mark.id, parts: mark.parts },
  })
})

test('a new quote can be styled in either editor and kept as a draft across reloads', async ({
  page,
}) => {
  await read(page)
  const margin = form(page)
  const full = page.getByRole('dialog')
  await choose(page, 's', 'm')
  await expect(body(page)).toBeFocused()
  await selected(margin, 'None')
  await button(margin, color('green')).click()
  await button(margin, 'Underline').click()
  await body(page).fill('Check for recognition')
  await selected(margin, 'Underline', 'green')
  await button(margin, 'Full editor').click()
  await selected(full, 'Underline', 'green')
  await button(full, color('blue')).click()
  await expect(full.locator('.entry-mark-sample')).toHaveAttribute('data-highlight', 'blue')
  await page.keyboard.press('Escape')
  await selected(margin, 'Underline', 'blue')
  await expect.poll(() => paint(page, 'underline-blue')).toEqual(['Fluency and familiarity'])
  await page.reload()
  await expect(button(page, 'Select text')).toBeEnabled()
  await expect.poll(() => paint(page, 'underline-blue')).toEqual([])
  await button(page, 'Margin').click()
  await expect(body(page)).toHaveValue('Check for recognition')
  await selected(margin, 'Underline', 'blue')
  await button(margin, 'Full editor').click()
  await button(full, 'Save reference entry').click()
  await expect(row(page)).toHaveAttribute('data-highlight', 'blue')
  await expect(row(page)).toHaveAttribute('data-style', 'underline')
  const id = await row(page).getAttribute('data-entry-id')
  await button(row(page), 'Edit comment').click()
  await button(margin, 'None').click()
  await selected(margin, 'None')
  await button(margin, 'Save comment').click()
  await expect(row(page)).toContainText('Color hidden')
  await button(row(page), 'Edit comment').click()
  await button(margin, color('red')).click()
  await selected(margin, 'Underline', 'red')
  await button(margin, 'Highlight').click()
  await button(margin, 'Save comment').click()
  await expect(row(page)).toHaveAttribute('data-highlight', 'red')
  await expect(row(page)).not.toHaveAttribute('data-style', 'underline')
  await expect(row(page)).toHaveAttribute('data-entry-id', id!)
  await expect.poll(() => paint(page, 'red')).toEqual(['Fluency and familiarity'])
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.highlights).toHaveLength(1)
  expect(data.highlights[0]).toMatchObject({ entryId: id, color: 'red' })
  expect(data.highlights[0].style).toBeUndefined()
  expect(data.notes.find((n) => n.id === id)?.body).toBe('Check for recognition')
})

test('retry saves one styled entry and the note page can restyle that same mark', async ({ page }) => {
  await read(page)
  await choose(page, 's', 'm')
  await body(page).fill('Check this after retry')
  await button(form(page), color('red')).click()
  await button(form(page), 'Underline').click()
  await rejectWrite(page, 'notes')
  await button(form(page), 'Save comment').click()
  await expect(button(page, 'Retry')).toBeVisible()
  await expect(page.getByText(/Comment saved/)).toHaveCount(0)
  await button(page, 'Retry').click()
  await expect(page.getByText(/Comment saved/)).toBeVisible()
  const id = await row(page).getAttribute('data-entry-id')
  await row(page).locator('.reader-linked').click()
  await page.reload()
  await button(page.getByRole('article'), 'Edit comment').click()
  const full = page.getByRole('dialog')
  await selected(full, 'Underline', 'red')
  await button(full, 'Highlight').click()
  await button(full, color('yellow')).click()
  await full.getByRole('textbox', { name: 'Comment', exact: true }).press('Control+Enter')
  await expect(full).toHaveCount(0)
  await button(page, 'Library').click()
  await expect.poll(() => paint(page, 'yellow')).toEqual(['Fluency and familiarity'])
  await expect.poll(() => paint(page, 'underline-red')).toEqual([])
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.highlights).toHaveLength(1)
  expect(data.highlights[0]).toMatchObject({ entryId: id, color: 'yellow' })
  expect(data.notes.filter((n) => n.body === 'Check this after retry')).toMatchObject([
    { id, source: { highlightId: data.highlights[0].id } },
  ])
})

test('page-only comments have no paint controls and removing a quotation clears its pending mark', async ({
  page,
}) => {
  await read(page)
  await button(page, 'Margin').click()
  const styles = form(page).getByRole('group', { name: 'Highlight style' })
  await expect(styles).toHaveCount(0)
  await button(page, 'Margin').click()
  await choose(page, 's', 'm')
  await button(form(page), 'Underline').click()
  await body(page).fill('For the whole section')
  await button(form(page), 'Remove quoted passage').click()
  await expect(styles).toHaveCount(0)
  await expect.poll(() => paint(page, 'underline-yellow')).toEqual([])
  await button(form(page), 'Save comment').click()
  await expect(row(page)).toContainText('For the whole section')
  await button(page, 'Settings').click()
  expect((await downloadBackup(page)).data.highlights).toHaveLength(0)
})

test('an earlier save cannot close a comment reopened from the margin', async ({ page }) => {
  await read(page)
  await choose(page, 's', 'Shift+h', 'm')
  const text = 'Reopen this entry while saving.'
  await body(page).fill(text)
  await withBlockedWrite(page, async () => {
    await body(page).press('Control+Enter')
    await expect(row(page)).toContainText(text)
    await expect(form(page).getByRole('status')).toHaveText('Saving…')
    await expect(body(page)).not.toBeEditable()
    await button(row(page), 'Edit comment').click()
    await expect(body(page)).toBeEditable()
  })
  await expect(page.getByText(/Comment saved/)).toBeVisible()
  await expect(body(page)).toBeFocused()
  await expect(body(page)).toHaveValue(text)
  await button(form(page), 'Underline').click()
  await button(form(page), 'Save comment').click()
  await expect(row(page)).toHaveAttribute('data-style', 'underline')
  await expect(row(page)).toContainText(text)
})

test.describe('Touch', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } })
  test('typing and restyling are immediate while the original highlight is still saving', async ({
    page,
  }) => {
    await read(page)
    await choose(page, 's', '+', 'ArrowDown', 'ArrowDown')
    const comment = 'This stays here. Hh, Ll and ?'
    const margin = form(page)
    await withBlockedWrite(page, async () => {
      await choose(page, 'Shift+h', 'm')
      await expect(body(page)).toBeFocused()
      // Raw keystrokes catch characters lost to a transient read-only field.
      await page.keyboard.type(comment)
      expect(await body(page).inputValue()).toBe(comment)
      for (const name of [
        color('blue'),
        color('red'),
        color('green'),
        color('yellow'),
        'None',
        'Underline',
      ]) {
        await choose(page, 'Shift+Tab')
        await expect(button(margin, name)).toBeFocused()
        if (name === color('red') || name === 'Underline') await choose(page, 'Space')
      }
      await selected(margin, 'Underline', 'red')
      await choose(page, 'Control+Enter')
    })
    await expect(page.getByText(/Comment saved/)).toBeVisible()
    await page.reload()
    await button(page, 'Margin').tap()
    await expect(row(page)).toHaveCount(1)
    await expect(row(page)).toHaveAttribute('data-style', 'underline')
    await expect(row(page)).toHaveAttribute('data-highlight', 'red')
    await expect(row(page)).toContainText(comment)
    await expect(row(page)).toContainText('2 passages')
  })

  test('a short landscape drawer reveals the active margin field below the header', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 320 })
    await read(page)
    await choose(page, 's', 'ArrowDown', '+', 'ArrowDown', 'ArrowDown')
    await withBlockedWrite(page, async () => {
      await choose(page, 'Shift+h', 'm')
      await expect(body(page)).toBeFocused()
    })
    const notice = page.locator('.reader-notice')
    await expect(notice).toContainText('Saved to this book')
    const bottom = await notice.evaluate((el) => el.getBoundingClientRect().bottom)
    const controls = form(page).getByRole('group', { name: 'Highlight style' })
    expect(bottom).toBeLessThanOrEqual(await controls.evaluate((el) => el.getBoundingClientRect().top))
    await expect(body(page)).toBeFocused()
    await expect(body(page)).toBeInViewport({ ratio: 1 })
    await expect
      .poll(() =>
        body(page).evaluate((el) => {
          const header = el.closest('.reader-panel')!.querySelector('header')!
          return el.getBoundingClientRect().top >= header.getBoundingClientRect().bottom
        }),
      )
      .toBe(true)
  })

  test('a long joined quotation stays keyboard accessible in the full editor', async ({ page }) => {
    await read(page)
    await button(page, 'Select text').tap()
    await choose(page, 'ArrowDown', '+', 'ArrowDown', 'ArrowDown', 'Shift+h')
    await button(page, 'Add comment').tap()
    await button(form(page), 'Full editor').tap()
    const quote = page.getByRole('dialog').locator('.source-quote p')
    await expect(quote).toHaveAttribute('tabindex', '0')
    await expect(quote).toContainText(' … ')
    await expect.poll(() => quote.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0)
    await quote.press('End')
    await expect(quote).toBeFocused()
    await expect
      .poll(() => quote.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
      .toBeLessThanOrEqual(1)
  })

  test('a narrow margin can underline a saved plain quotation without typing another comment', async ({
    page,
  }) => {
    await read(page)
    await button(page, 'Select text').tap()
    await button(page, 'Add comment').tap()
    await body(page).fill('Why does it feel familiar?')
    await button(form(page), 'Save comment').tap()
    await expect(row(page)).toContainText('Why does it feel familiar?')
    const id = await row(page).getAttribute('data-entry-id')
    await button(row(page), 'Edit comment').tap()
    const margin = form(page)
    await expect(body(page)).toBeFocused()
    await expect(body(page)).toBeInViewport({ ratio: 1 })
    await selected(margin, 'None')
    for (const name of [
      'Highlight',
      'Underline',
      'None',
      ...['yellow', 'green', 'red', 'blue'].map(color),
    ]) {
      await expect(button(margin, name)).toBeInViewport({ ratio: 1 })
    }
    // Intersection alone doesn't catch controls behind the sticky Margin header.
    const header = page.locator('.reader-panel > header')
    const bottom = await header.evaluate((el) => el.getBoundingClientRect().bottom)
    const top = await button(margin, 'Highlight').evaluate((el) => el.getBoundingClientRect().top)
    expect(top).toBeGreaterThanOrEqual(bottom)
    await button(margin, 'Underline').tap()
    await button(margin, color('blue')).tap()
    await selected(margin, 'Underline', 'blue')
    await expect(button(margin, 'Save comment')).toBeEnabled()
    await button(margin, 'Save comment').tap()
    await expect(row(page)).toHaveAttribute('data-entry-id', id!)
    await expect(row(page)).toHaveAttribute('data-style', 'underline')
    await expect(row(page)).toHaveAttribute('data-highlight', 'blue')
    await expect(row(page)).toContainText('Why does it feel familiar?')
    await button(page, 'Close panel').tap()
    await expect.poll(() => paint(page, 'underline-blue')).toEqual(['Fluency and familiarity'])
  })
})
