import type { Page } from '@playwright/test'
import { epubFixture, pdfFixture } from '../reader/fixtures'
import { downloadBackup } from './download'
import { expect, test } from './harness'

test.describe.configure({ timeout: 90_000 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const input = (page: Page) => page.getByLabel('Import book file')
const boxes = (page: Page) => dialog(page).getByRole('checkbox')
const review = (page: Page) =>
  expect(dialog(page).getByRole('heading', { name: 'Review books' })).toBeVisible({ timeout: 40_000 })
const invalid = {
  name: 'broken.epub',
  mimeType: 'application/epub+zip',
  buffer: Buffer.from('not an ebook'),
}

// Read the revision from a fresh connection, so both a premature write and
// submitting one transaction per file would fail the test.
async function revision(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('lumen-library')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const request = db.transaction('revision').objectStore('revision').get('main')
    db.close()
    return new Promise<number>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  })
}

async function snapshot(page: Page) {
  await button(page, 'Settings').click()
  const saved = await downloadBackup(page)
  await page.keyboard.press('Escape')
  return saved
}

test('mixed files are staged, compared by bytes and added to one shelf in a single write', async ({
  page,
}) => {
  const pdf = pdfFixture()
  const other = { ...pdfFixture('0 0 0 rg 20 20 40 40 re f'), name: 'revised.pdf' }
  const copy = { ...pdf, name: 'renamed.pdf' }
  const epub = epubFixture()
  expect(other.buffer.length).toBe(pdf.buffer.length)
  await page.goto('/#library')
  await button(page, 'Import book').click()
  const before = await revision(page)
  await input(page).setInputFiles([pdf, epub, invalid, copy, other])
  await review(page)
  expect(await revision(page)).toBe(before)
  await expect(dialog(page).getByRole('status')).toContainText('3 of 5 selected')
  await expect(dialog(page).getByRole('status')).toContainText('1 exact copy')
  await expect(dialog(page).getByText(/Could not open this EPUB/)).toBeVisible()
  await expect(boxes(page)).toHaveCount(4)
  await expect(boxes(page).first()).toBeFocused()
  await expect(boxes(page).nth(2)).not.toBeChecked()
  await expect(boxes(page).last()).toBeChecked()
  await page.keyboard.press('j')
  await expect(boxes(page).nth(1)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(boxes(page).nth(2)).toBeFocused()
  await page.keyboard.press('End')
  await expect(boxes(page).last()).toBeFocused()
  await page.keyboard.press('Space')
  await expect(button(page, 'Add 2 books')).toBeEnabled()
  const shelf = dialog(page).getByLabel('Shelf Optional')
  await shelf.fill('   Field    studies  ')
  await shelf.press('Control+Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect.poll(() => revision(page)).toBe(before + 1)
  await expect(page).toHaveURL(/#library$/)
  await page.reload()
  const first = await snapshot(page)
  const imported = first.data.books.filter((book) => book.shelves?.includes('Field studies'))
  expect(imported.map((book) => book.title)).toEqual(['Recall reader', 'Field Notes'])
  expect(Buffer.from(await first.files[imported[0].id].arrayBuffer())).toEqual(pdf.buffer)
  expect(Buffer.from(await first.files[imported[1].id].arrayBuffer())).toEqual(epub.buffer)

  // Same titles, names and lengths are not enough to skip a changed edition.
  await button(page, 'Import book').click()
  await input(page).setInputFiles([copy, other, { ...epub, name: 'new-name.epub' }])
  await review(page)
  await expect(dialog(page).getByText('Already in library', { exact: true })).toHaveCount(2)
  await expect(boxes(page).first()).not.toBeChecked()
  await expect(boxes(page).nth(1)).toBeChecked()
  await expect(boxes(page).last()).not.toBeChecked()
  await shelf.fill('FIELD STUDIES')
  await button(page, 'Add 1 book').click()
  await expect.poll(() => revision(page)).toBe(before + 2)
  const second = await snapshot(page)
  expect(second.data.books.slice(1)).toEqual(first.data.books)
  const edition = second.data.books[0]
  expect(edition.shelves).toEqual(['Field studies'])
  expect(Buffer.from(await second.files[edition.id].arrayBuffer())).toEqual(other.buffer)
})

test('a renamed single duplicate can reopen the original or deliberately start a separate copy', async ({
  page,
}) => {
  // Rebuilding the EPUB gives its ZIP entries fresh modification times.
  const originalFile = epubFixture()
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await input(page).setInputFiles(originalFile)
  await button(page, 'Next section').click()
  await expect(page.getByRole('heading', { name: 'After dark' })).toBeVisible()
  await button(page, 'Add bookmark').click()
  await expect(button(page, 'Remove bookmark')).toBeVisible()
  const original = page.url()
  const duplicate = async () => {
    await button(page, 'Library').click()
    await button(page, 'Import book').click()
    await input(page).setInputFiles({ ...originalFile, name: 'another title.epub' })
    await expect(dialog(page).getByRole('heading', { name: 'Already in your library' })).toBeVisible()
    await expect(button(page, 'Open existing')).toBeFocused()
  }
  await duplicate()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(original)
  await expect(button(page, 'Remove bookmark')).toBeVisible()
  await duplicate()
  await button(page, 'Add another copy').click()
  await expect(page.getByRole('heading', { name: 'The clearing' })).toBeVisible()
  await expect(page).not.toHaveURL(original)
  await expect(button(page, 'Add bookmark')).toBeVisible()
  const copies = (await snapshot(page)).data.books.filter((book) => book.title === 'Field Notes')
  expect(copies).toHaveLength(2)
  expect(copies[1].bookmarks).toHaveLength(1)
  expect(copies[1].page).toBe(2)
})

test('closing inspection prevents a late reader load from adding any files', async ({ page }) => {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  const before = await revision(page)
  const control = await page.evaluateHandle(() => {
    const original = File.prototype.arrayBuffer
    let release!: () => void
    const wait = new Promise<void>((resolve) => {
      release = resolve
    })
    let reads = 0
    File.prototype.arrayBuffer = async function () {
      reads++
      await wait
      return original.call(this)
    }
    return { reads: () => reads, release }
  })
  await input(page).setInputFiles([epubFixture(), pdfFixture()])
  await expect.poll(() => control.evaluate((c) => c.reads())).toBe(1)
  await button(page, 'Cancel').click()
  await expect(dialog(page)).toHaveCount(0)
  await control.evaluate((c) => c.release())
  await button(page, 'Import book').click()
  await input(page).setInputFiles([invalid, epubFixture()])
  await review(page)
  await expect(button(page, 'Add 1 book')).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  expect(await control.evaluate((c) => c.reads())).toBe(2)
  expect(await revision(page)).toBe(before)
})

test.describe('narrow drop target', () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true })
  test('night mode accepts a dropped batch, skips unsupported files and cancels without a write', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
    await page.goto('/#library')
    await button(page, 'Import book').tap()
    const before = await revision(page)
    const transfer = await page.evaluateHandle((bytes) => {
      const dt = new DataTransfer()
      const content = new Uint8Array(bytes)
      dt.items.add(
        new File([content], 'Weather field notes, a very long file name for a small phone.epub', {
          type: 'application/epub+zip',
        }),
      )
      dt.items.add(new File([content], 'duplicate.epub', { type: 'application/epub+zip' }))
      dt.items.add(new File(['unrelated text'], 'notes.txt', { type: 'text/plain' }))
      return dt
    }, Array.from(epubFixture().buffer))
    await dialog(page)
      .getByRole('button', { name: /Choose or drop files/ })
      .dispatchEvent('drop', { dataTransfer: transfer })
    await review(page)
    await expect(dialog(page).getByText('Choose a PDF or EPUB file.')).toBeVisible()
    await expect(boxes(page).last()).not.toBeChecked()
    await boxes(page).last().tap()
    await expect(dialog(page).getByText(/Checked copies/)).toBeVisible()
    await expect(button(page, 'Add 2 books')).toBeInViewport({ ratio: 1 })
    await button(page, 'Clear selection').tap()
    await expect(button(page, 'Add books')).toBeDisabled()
    await button(page, 'Select new').tap()
    await expect(boxes(page).first()).toBeChecked()
    await expect(boxes(page).last()).not.toBeChecked()
    expect(await dialog(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await button(page, 'Cancel').tap()
    expect(await revision(page)).toBe(before)
  })
})
