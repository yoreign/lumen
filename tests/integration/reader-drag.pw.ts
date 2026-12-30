import type { Page } from '@playwright/test'
import { downloadBackup } from './download'
import { expect, test } from './harness'

test.use({ viewport: { width: 1366, height: 768 } })
test.describe.configure({ timeout: 90_000 })

const first = 'Under a high sun, open water usually reflects less light than'
const last = 'snow-covered ice and absorbs more energy.'
const sentence = first + ' ' + last
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const writing = (page: Page) => page.getByRole('textbox', { name: 'Margin comment', exact: true })
const selected = (page: Page) =>
  page.evaluate(() => window.getSelection()?.toString().replace(/\s+/g, ' ').trim())

async function guide(page: Page) {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await button(page, 'Try the field guide').click()
  await button(page, 'Next page').click()
  const layer = page.locator('.textLayer')
  const line = layer.getByText(first, { exact: true })
  await expect(line).toBeVisible({ timeout: 20_000 })
  await expect(button(page, 'Select text')).toBeVisible()
  await line.evaluate((el) => {
    const scroller = el.closest('[aria-label="Reading area"]')!
    scroller.scrollTop += el.getBoundingClientRect().top - 180
  })
  return { layer, line }
}

test('PDF mouse drags keep the native anchor and stop at the line edge, including a backwards drag', async ({
  page,
}) => {
  const { layer, line } = await guide(page)
  const raw = (await layer.textContent())!
  const start = raw.indexOf(first)
  expect(start).toBeGreaterThan(0)
  const a = (await line.boundingBox())!
  const b = (await layer.getByText(last, { exact: true }).boundingBox())!
  const left = a.x + 1
  const top = a.y + a.height / 2
  const right = b.x + b.width
  const bottom = b.y + b.height / 2
  const actions = page.getByRole('group', { name: 'Passage actions' })
  const drag = async (x: number, y: number, toX: number, toY: number, steps = 9) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(toX, toY, { steps })
    // WebKit's temporary selection can put this toolbar directly under the mouse.
    if (steps > 1) await expect(actions).toBeHidden()
    await page.mouse.up()
  }
  const dismiss = async () => {
    await expect(actions).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(actions).toBeHidden()
  }

  // Releasing over ink must still allow ordinary mid-line selections.
  await drag(left, top, b.x + b.width / 2, bottom)
  expect(await selected(page)).toMatch(/^Under a high sun,.+ snow-covered .+/)
  expect(await selected(page)).not.toContain('energy.')
  await dismiss()
  for (const end of [right - 2, right + 2, right + 26]) {
    await drag(left, top, end, bottom)
    expect(await selected(page)).toBe(sentence)
    await dismiss()
  }
  await drag(right - 2, bottom, left - 8, top)
  expect(await selected(page)).toBe(sentence)
  expect(await page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe(last)
  await dismiss()

  // A single fast mouse movement should work even with an immediate M.
  await drag(left, top, right + 26, bottom, 1)
  await page.keyboard.press('m')
  await expect(writing(page)).toBeFocused()
  await expect(page.locator('.reader-margin-excerpt > span')).toHaveText(sentence)
  const thought = 'Open water absorbs more sunlight.'
  await writing(page).fill(thought)
  await writing(page).press('Control+Enter')
  await expect(writing(page)).toHaveValue('')
  await expect(page.getByText('Comment saved · Page 2', { exact: true })).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes.find((note) => note.body === thought)?.source).toMatchObject({
    page: 2,
    quote: sentence,
    start,
    end: raw.indexOf(last) + last.length,
  })
})

test('a long margin quotation can be inspected to the end without dropping the draft', async ({
  page,
}) => {
  const { line } = await guide(page)
  // Deliberately take the rest of the page, including the figure and footer.
  await line.evaluate((el) => {
    const root = el.closest('.textLayer')!
    window.getSelection()!.setBaseAndExtent(el.firstChild!, 0, root, root.childNodes.length)
  })
  const quote = (await selected(page))!
  expect(quote.length).toBeGreaterThan(500)
  await button(page, 'Add comment').click()
  const draft = 'Check how the positive loop closes.'
  await writing(page).fill(draft)
  const open = page.getByRole('button', { name: /Show full quote/ })
  await expect(open).toContainText(quote.length + ' chars')
  await expect(open).toHaveAttribute('aria-expanded', 'false')
  await open.press('Enter')
  const passage = page.getByRole('region', { name: 'Quoted passage' })
  await expect(passage).toHaveText(quote)
  await page.keyboard.press('Tab')
  await expect(passage).toBeFocused()
  await page.keyboard.press('End')
  await expect
    .poll(() => passage.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
    .toBeLessThan(2)
  await expect(writing(page)).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Space')
  await expect(open).toHaveAttribute('aria-expanded', 'false')
  await page.setViewportSize({ width: 320, height: 568 })
  await open.click()
  await expect(passage).toHaveText(quote)
  expect(await passage.evaluate((el) => el.scrollTop)).toBe(0)
  expect(await page.locator('.reader-panel').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await expect(writing(page)).toHaveValue(draft)
  await button(page, 'Remove quoted passage').click()
  await expect(passage).toHaveCount(0)
  await expect(writing(page)).toHaveValue(draft)
})
