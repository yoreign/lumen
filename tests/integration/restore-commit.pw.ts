import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { downloadBackup } from './download'
import { expect, goToDesk, test } from './harness'

const incoming = 'incoming-volume'
const restoredHeading = '1 flashcard to review'

async function settings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Restore backup' })).toBeEnabled()
}

async function prepareRestore(page: Page) {
  await settings(page)
  const original = await downloadBackup(page)
  // A valid replacement with a distinctive queue and one additional real EPUB.
  // The last file write happens after the metadata changes have been queued.
  const { books, cards } = original.data
  const extra = { ...books[0], id: incoming, title: 'Archive edition' }
  const data = { ...original.data, books: [...books, extra], cards: cards.slice(0, 1) }
  const files: Record<string, Blob> = { ...original.files, [incoming]: original.files[books[0].id] }
  const archive = await exportBackup(data, async (id) => files[id])
  await page.getByLabel('Backup file').setInputFiles({
    name: 'archive.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await expect(page.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  return { original, replacement: { data, files } }
}

async function verifyLibrary(
  page: Page,
  expected: Pick<Awaited<ReturnType<typeof downloadBackup>>, 'data' | 'files'>,
) {
  await settings(page)
  const copy = await downloadBackup(page)
  expect(copy.data).toEqual(expected.data)
  for (const [id, file] of Object.entries(expected.files))
    expect(await copy.files[id].arrayBuffer()).toEqual(await file.arrayBuffer())
  await page.keyboard.press('Escape')
}

// An earlier read-only transaction must finish before the overlapping restore
// can write. Keep one real request queued until the test releases the reader.
async function withReader(page: Page, check: () => Promise<void>) {
  const reader = await page.evaluateHandle(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('lumen-library')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const tx = db.transaction('revision', 'readonly')
    const revision = tx.objectStore('revision')
    let reading = true
    function next() {
      if (reading) revision.get('main').onsuccess = next
    }
    next()
    return () => {
      reading = false
      db.close()
    }
  })
  try {
    await check()
  } finally {
    await reader.evaluate((release) => release())
    await reader.dispose()
  }
}

test('a restore publishes the new Desk only after the entire library has committed', async ({
  page,
}) => {
  await goToDesk(page)
  const { replacement } = await prepareRestore(page)
  await withReader(page, async () => {
    await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
    const busy = page.getByRole('status').filter({ hasText: 'Restoring your library' })
    await expect(busy).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(busy).toBeVisible()
    await expect(page.getByText('Backup loaded', { exact: true })).toHaveCount(0)
    await expect(page.getByText(restoredHeading, { exact: true })).toHaveCount(0)
  })

  await Promise.all([
    expect(page.getByRole('heading', { name: restoredHeading, exact: true })).toBeVisible(),
    expect(page.getByText('Backup loaded', { exact: true })).toBeVisible(),
  ])
  await page.reload()
  await expect(page.getByRole('heading', { name: restoredHeading, exact: true })).toBeVisible()
  await verifyLibrary(page, replacement)
})

test('a quota failure rolls back the library and keeps the unfinished edit attached to its note', async ({
  page,
}) => {
  await page.goto('/#notes/idea-0')
  const edit = page.getByRole('button', { name: 'Edit', exact: true })
  const body = page.getByRole('textbox', { name: 'Note', exact: true })
  const draft = 'A thought written before the attempted replacement.'
  await edit.click()
  await body.fill(draft)
  await body.press('Escape')
  const { original } = await prepareRestore(page)

  // Fail just the incoming file, after earlier writes and deletes. Allow every
  // other request through to the browser, including the next ordinary edit.
  await page.evaluate((id) => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'books' && key === id) {
        IDBObjectStore.prototype.put = put
        throw new DOMException('No space left for this book.', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  }, incoming)
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Backup was not restored')
  await expect(dialog).toContainText(/space|quota|storage/i)
  await expect(page.getByText('Backup loaded', { exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Retrieval practice', exact: true })).toBeVisible()
  await verifyLibrary(page, original)
  await page.reload()
  await edit.click()
  await expect(body).toHaveValue(draft)
  await body.press('Control+Enter')
  await expect(page.getByText('Main note saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('article')).toContainText(draft)
})

test('reloading before the restore can start writing leaves the original library intact', async ({
  page,
  context,
}) => {
  await goToDesk(page)
  const { original } = await prepareRestore(page)
  // Keep the reader on a separate same-origin page so the reload cannot
  // release the transaction before the restoring document is gone.
  const blocker = await context.newPage()
  await blocker.goto('/sun.svg')
  await page.bringToFront()
  await withReader(blocker, async () => {
    await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Restoring your library' })).toBeVisible()
    page.once('dialog', (prompt) => prompt.accept())
    await page.reload({ waitUntil: 'commit' })
  })
  await blocker.close()
  await verifyLibrary(page, original)
})
