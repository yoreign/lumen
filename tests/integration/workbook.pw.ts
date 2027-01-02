import { readFile } from 'node:fs/promises'
import type { Locator, Page } from '@playwright/test'
import { downloadBackup } from './download'
import { expect, goToDesk, test, openWorkspace } from './harness'

const title = 'Lumen Field Guide · Why ice changes a lake'
const definition = 'Albedo is the fraction of sunlight a surface reflects.'
const label = 'More energy absorbed'
const front = 'In the lake ice loop, what changes after less light is reflected?'
const back = 'The lake absorbs more solar energy.'
const description = 'Ice and open water beside a four-step reinforcing feedback loop.'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const reader = (page: Page) => page.getByRole('region', { name: 'Reading area' })
const citation = (page: Page) => page.getByRole('button', { name: /Why ice changes a lake.*p\. 2/ })

async function relativeBox(item: Locator, within: Locator) {
  // Closing Find resizes the PDF. Its text layer can still be hidden while
  // the new canvas paints, even after the capture control becomes enabled.
  await expect(item).toBeVisible()
  await expect(within).toBeVisible()
  const [box, image] = await Promise.all([item.boundingBox(), within.boundingBox()])
  if (!box || !image) throw Error('Missing diagram or label bounds')
  return {
    left: (box.x - image.x) / image.width,
    top: (box.y - image.y) / image.height,
    right: (box.x + box.width - image.x) / image.width,
    bottom: (box.y + box.height - image.y) / image.height,
  }
}

type Label = Awaited<ReturnType<typeof relativeBox>>

async function makeCard(page: Page) {
  const area = reader(page)
  await expect(button(page, 'Capture diagram')).toBeEnabled({ timeout: 15_000 })
  // Use the selectable label itself, so the test detects a mask that drifts off the words.
  const labelBox = await relativeBox(area.getByText(label, { exact: true }), area.locator('canvas'))
  await page.keyboard.press('i')
  const frame = page.getByRole('group', { name: 'Crop area' })
  await expect(frame).toBeFocused()
  await page.keyboard.press('f')
  await expect(frame).toHaveAttribute('data-full', 'true')
  await page.keyboard.press('Enter')
  const editor = page.getByRole('region', { name: 'Flashcard image' })
  await expect(editor.locator('img')).toBeVisible({ timeout: 15_000 })
  const layer = editor.locator('.lc-mask-layer')
  await layer.scrollIntoViewIfNeeded()
  const box = (await layer.boundingBox())!
  const move = (x: number, y: number) => page.mouse.move(box.x + x * box.width, box.y + y * box.height)
  await move(labelBox.left - 0.015, labelBox.top - 0.012)
  await page.mouse.down()
  await move(labelBox.right + 0.015, labelBox.bottom + 0.012)
  await page.mouse.up()
  await expect(button(page, 'Mask 1')).toBeVisible()
  await editor.getByLabel('Image description').fill(description)
  await page.getByLabel('Front', { exact: true }).fill(front)
  await page.getByLabel('Back', { exact: true }).fill(back)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  return labelBox
}

async function reveal(page: Page, session: 'Review' | 'Practice', labelBox: Label) {
  const stage = page.getByRole('region', { name: session, exact: true })
  await expect(stage.getByRole('heading', { name: front })).toBeVisible()
  const image = stage.getByRole('img', { name: 'Study image with 1 area hidden' })
  await expect(image).toBeVisible()
  await expect(stage.getByText(back, { exact: true })).toHaveCount(0)
  const mask = await relativeBox(stage.locator('.lc-mask.is-hidden'), image)
  expect(mask.left).toBeLessThan(labelBox.left)
  expect(mask.right).toBeGreaterThan(labelBox.right)
  expect(mask.top).toBeLessThan(labelBox.top)
  expect(mask.bottom).toBeGreaterThan(labelBox.bottom)
  expect(mask.bottom - mask.top).toBeLessThan(0.07)
  await page.keyboard.press('Space')
  await expect(stage.getByRole('img', { name: description })).toBeVisible()
  await expect(stage.locator('.lc-mask.is-hidden')).toHaveCount(0)
  await expect(stage.getByText(back, { exact: true })).toBeVisible()
  await expect(citation(page)).toBeVisible()
}

async function expandCard(page: Page) {
  await button(page, 'Flashcards').click()
  await page.getByRole('textbox', { name: 'Search flashcards' }).fill(front)
  await page.getByRole('button', { name: /In the lake ice loop/ }).click()
  await expect(page.getByRole('img', { name: description })).toBeVisible()
}

test('a field guide diagram, its review schedule and the cited page survive a portable backup', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000)
  await goToDesk(page)
  await button(page, 'Settings').click()
  await button(page, 'Remove examples').click()
  await button(page, 'Remove examples').click()
  await expect(page.getByRole('heading', { name: 'Start with a passage' })).toBeVisible()
  await button(page, 'View library').click()
  await button(page, 'Import book').click()
  await button(page, 'Try the field guide').click()
  await expect(reader(page).getByText('Why ice', { exact: true })).toBeVisible({ timeout: 20_000 })
  await page.keyboard.press('f')
  const search = page.getByRole('searchbox', { name: 'Find in book' })
  await search.fill(definition)
  await expect(page.getByText('1 match', { exact: true })).toBeVisible({ timeout: 15_000 })
  await search.press('Enter')
  await expect(page.getByLabel('Jump to page')).toHaveValue('2')
  await expect(reader(page).getByText(definition, { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(search).toHaveCount(0)
  const labelBox = await makeCard(page)

  // Park on a different page to distinguish following the source from resuming the book.
  await button(page, 'Next page').click()
  await expect(reader(page).getByText('Where do the watts go?')).toBeVisible()
  await openWorkspace(page, 'Desk')
  await expect(page.getByRole('heading', { name: '1 flashcard to review' })).toBeVisible()
  await page.keyboard.press('Space')
  await reveal(page, 'Review', labelBox)
  await page.keyboard.press('4')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await expandCard(page)
  await citation(page).click()
  await expect(reader(page).getByText(definition, { exact: true })).toBeVisible()
  await button(page, 'Add bookmark').click()
  await expect(button(page, 'Remove bookmark')).toBeVisible()
  const jump = page.getByLabel('Jump to page')
  await jump.fill('4')
  await jump.press('Enter')
  await expect(reader(page).getByText('From a patch to a lake')).toBeVisible()

  await button(page, 'Settings').click()
  const saved = await downloadBackup(page)
  expect(saved.file.name).toMatch(/\.lumen$/)
  const { books, cards, logs } = saved.data
  expect(books).toHaveLength(1)
  expect(books[0]).toMatchObject({
    title,
    author: 'Lumen Editions',
    format: 'pdf',
    pages: 6,
    page: 4,
    bookmarks: [{ page: 2 }],
  })
  expect(cards).toHaveLength(1)
  expect(cards[0]).toMatchObject({
    front,
    back,
    source: { bookId: books[0].id, page: 2, quote: '' },
    figure: { description },
    schedule: { reps: 1 },
  })
  const figure = cards[0].figure!
  expect(figure.masks).toHaveLength(1)
  expect(logs).toMatchObject([{ cardId: cards[0].id, grade: 4 }])
  expect(cards[0].due).toBeGreaterThan(logs[0].at)
  const original = await readFile(new URL('../../output/pdf/lake-feedback.pdf', import.meta.url))
  expect(Buffer.compare(Buffer.from(await saved.files[books[0].id].arrayBuffer()), original)).toBe(0)

  // A blank browser cannot fall back to the old IndexedDB or fetch the starter PDF again.
  const fresh = await browser.newContext({
    baseURL,
    viewport: { width: 1120, height: 780 },
    serviceWorkers: 'block',
  })
  try {
    await fresh.route(/\.pdf(?:\?.*)?$/i, (request) => request.abort())
    const restored = await fresh.newPage()
    const errors: string[] = []
    restored.on('pageerror', (error) => errors.push(error.message))
    await goToDesk(restored)
    await button(restored, 'Settings').click()
    await restored.getByLabel('Backup file').setInputFiles(saved.file)
    await expect(restored.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
    await button(restored, 'Restore backup').click()
    await expect(restored.getByText('Backup loaded', { exact: true })).toBeVisible()
    await restored.reload()
    await button(restored, 'Settings').click()
    const copy = await downloadBackup(restored)
    expect(copy.data.books).toEqual(books)
    expect(copy.data.cards).toEqual(cards)
    expect(copy.data.logs).toEqual(logs)
    for (const id of [books[0].id, figure.id]) {
      const before = Buffer.from(await saved.files[id].arrayBuffer())
      const after = Buffer.from(await copy.files[id].arrayBuffer())
      expect(Buffer.compare(before, after)).toBe(0)
    }
    await restored.keyboard.press('Escape')
    await button(restored, 'View library').click()
    await restored.getByRole('button', { name: /6 pages.*Why ice changes a lake/i }).click()
    await expect(reader(restored).getByText('From a patch to a lake')).toBeVisible({ timeout: 15_000 })
    await expandCard(restored)
    await button(restored, 'Practice').click()
    await reveal(restored, 'Practice', labelBox)
    await citation(restored).click()
    await expect(reader(restored).getByText(label, { exact: true })).toBeVisible()
    await expect(restored.getByLabel('Jump to page')).toHaveValue('2')
    await expect(button(restored, 'Remove bookmark')).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await fresh.close()
  }
})
