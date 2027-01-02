import type { Page } from '@playwright/test'
import { createNote, expect, test } from './harness'
import { downloadBackup } from './download'

async function settings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Restore backup' })).toBeEnabled()
}

async function restore(page: Page, { file }: Awaited<ReturnType<typeof downloadBackup>>) {
  await page.getByLabel('Backup file').setInputFiles(file)
  await expect(page.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await page.getByRole('button', { name: 'Restore backup' }).click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
}

test('a saved Settings tab cannot export an older revision as the latest backup', async ({
  page,
  context,
}) => {
  await page.goto('/#notes')
  await settings(page)
  const other = await context.newPage()
  await other.goto('/#notes')
  const title = 'After opening Settings'
  await createNote(other, title, 'This belongs in the next backup.')
  await settings(other)
  const latest = await downloadBackup(other)
  expect(latest.data.notes.some((n) => n.title === title)).toBe(true)

  await page.bringToFront()
  const downloads: string[] = []
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  await page.getByRole('button', { name: 'Export backup' }).click()
  await expect(page.getByRole('dialog')).toContainText('Reload this tab, then export again.')
  await page.reload()
  await settings(page)
  expect(downloads).toEqual([])
  expect((await downloadBackup(page)).data).toEqual(latest.data)
})

test('a diagram draft resumed after restoring a backup stays restorable itself', async ({ page }) => {
  await page.goto('/#cards')
  await settings(page)
  const original = await downloadBackup(page)
  await page.keyboard.press('Escape')

  const front = 'Which shape is shaded?'
  await page.getByRole('button', { name: 'Create flashcard', exact: true }).click()
  await page.getByLabel('Front', { exact: true }).fill(front)
  await page.getByLabel('Back', { exact: true }).fill('A square')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.getContext('2d')!.fillRect(50, 40, 64, 64)
    return canvas.toDataURL().split(',')[1]
  })
  await page.getByLabel('Image file').setInputFiles({
    name: 'square.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await expect(page.getByRole('region', { name: 'Flashcard image' }).locator('img')).toBeVisible()
  await page.keyboard.press('Escape')
  await settings(page)
  await restore(page, original)
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: /^Resume flashcard/ }).click()
  await expect(page.getByLabel('Front', { exact: true })).toHaveValue(front)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await settings(page)
  const copy = await downloadBackup(page)
  const figure = copy.data.cards.find((c) => c.front === front)?.figure
  expect(figure).toBeDefined()
  expect(copy.files[figure!.id].size).toBeGreaterThan(0)
  await restore(page, copy)
})

test('a second local origin starts separately and restores the transferred library byte for byte', async ({
  page,
  context,
}) => {
  await page.goto('/#notes')
  const title = 'A portable observation'
  await createNote(page, title, 'Links to [[Retrieval practice]] survive the move.')
  await settings(page)
  const original = await downloadBackup(page)

  // The server and browser profile are identical. A different loopback hostname
  // creates an independent IndexedDB origin, like moving to a portable edition.
  const destination = new URL(page.url())
  destination.hostname = destination.hostname === 'localhost' ? '127.0.0.1' : 'localhost'
  const other = await context.newPage()
  await other.goto(destination.href)
  await settings(other)
  const initial = await downloadBackup(other)
  expect(initial.data.notes.some((n) => n.title === title)).toBe(false)
  await restore(other, original)
  await other.reload()
  await settings(other)
  const moved = await downloadBackup(other)
  expect(moved.data).toEqual(original.data)
  for (const [id, blob] of Object.entries(original.files))
    expect(await moved.files[id].arrayBuffer()).toEqual(await blob.arrayBuffer())
  await other.keyboard.press('Escape')
  await other.goto(new URL('/#notes', destination).href)
  await createNote(other, 'Local addition', 'This one only belongs in the second library.')
  await settings(other)
  await page.bringToFront()
  expect((await downloadBackup(page)).data).toEqual(original.data)
})

test('an interrupted note save offers a recovery copy and survives a successful retry', async ({
  page,
  context,
}) => {
  await page.goto('/#notes')
  await expect(page.getByRole('heading', { name: 'All notes', exact: true })).toBeVisible()

  // Interrupt one write after the browser acknowledged the note block.
  // This script is limited to this page and restores the method immediately.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      if (this.name === 'parts' && Array.isArray(key) && key[0] === 'notes') {
        IDBObjectStore.prototype.put = put
        request.addEventListener('success', () => this.transaction.abort(), { once: true })
      }
      return request
    }
  })
  const title = 'Save this observation'
  await createNote(page, title, 'Written before an interrupted save.')
  const warning = page.getByRole('alert')
  await warning.getByRole('button', { name: 'Backup' }).click()
  await expect(page.getByRole('dialog')).toContainText('unsaved work from this tab')
  const recovered = await downloadBackup(page)
  expect(recovered.data.notes.some((n) => n.title === title)).toBe(true)

  const other = await context.newPage()
  await other.goto('/#notes')
  await settings(other)
  expect((await downloadBackup(other)).data.notes.some((n) => n.title === title)).toBe(false)
  await other.close()
  await page.keyboard.press('Escape')
  await warning.getByRole('button', { name: 'Retry' }).click()
  await settings(page)
  await page.reload()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await expect(page.getByRole('dialog')).not.toContainText('Resume main note')
})

test('a disconnected tab can download its unsaved text as a restorable recovery copy', async ({
  page,
}) => {
  await page.goto('/#notes')
  await expect(page.getByRole('heading', { name: 'All notes', exact: true })).toBeVisible()
  // A version change closes the older app's handle, as it would during an upgrade.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('lumen-library', 8)
        opening.onsuccess = () => {
          opening.result.close()
          resolve()
        }
        opening.onerror = () => reject(opening.error)
      }),
  )
  const title = 'Keep text through an upgrade'
  await createNote(page, title, 'This tab is still open.')
  await page.getByRole('alert').getByRole('button', { name: 'Backup' }).click()
  await page.getByRole('button', { name: 'Export backup' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('The library connection closed.')
  const copy = await downloadBackup(page, 'Download recovery copy')
  expect(copy.file.name).toBe('Lumen-tab-recovery.lumen')
  expect(copy.data.notes.some((n) => n.title === title)).toBe(true)
  expect(copy.data.books).toHaveLength(0)
  await expect(dialog).toContainText('stored only on disk were left out')
})
