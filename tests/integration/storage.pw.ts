import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { downloadBackup } from './download'
import { createNote, expect, goToDesk, test } from './harness'

test('a full backup restores notes, scheduling history and the original books', async ({ page }) => {
  await goToDesk(page)
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  await page.keyboard.press('Escape')
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Main notes' })
    .click()
  const title = 'Notebook 𓆉 — Δ'
  await createNote(page, title, 'Spacing and [[Retrieval cues]]')
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  await settings.click()
  const modal = page.getByRole('dialog')
  const restore = modal.getByRole('button', { name: 'Restore backup' })
  await expect(restore).toBeEnabled()
  const saved = await downloadBackup(page)
  expect(saved.data.logs).toHaveLength(1)
  expect(saved.data.notes.find((note) => note.title === title)?.body).toContain('Retrieval cues')
  expect(saved.data.books.length).toBeGreaterThan(0)
  await modal.getByRole('button', { name: 'Remove examples' }).click()
  await modal.getByRole('button', { name: 'Remove examples' }).click()
  await expect(page.getByRole('heading', { name: 'Build your first deck' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Notebook 𓆉/ })).toBeVisible()
  await settings.click()
  await expect(restore).toBeEnabled()
  const input = page.getByLabel('Backup file')
  await input.setInputFiles({
    name: 'damaged.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('LUMEN-1\n123'),
  })
  await expect(modal.getByRole('status').filter({ hasText: 'unchanged' })).toBeVisible()
  await expect(modal).toContainText('0 books')
  await input.setInputFiles(saved.file)
  await expect(modal.getByRole('heading', { name: /Restore backup/ })).toBeVisible()
  await restore.click()
  await expect(
    page.getByRole('heading', {
      name: saved.data.cards.length - 1 + ' flashcards to review',
    }),
  ).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: /^Notebook 𓆉/ })).toBeVisible()
  const first = saved.data.books[0]
  await page.getByRole('button', { name: /View library/ }).click()
  const upcomingBook = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download ' + first.title }).click()
  const book = await upcomingBook
  expect(await readFile(await book.path())).toEqual(
    Buffer.from(await saved.files[first.id].arrayBuffer()),
  )
})

async function holdOpenEditor(tab: Page, title: string, body: string) {
  await tab.getByRole('button', { name: 'New main note', exact: true }).first().click()
  await tab.getByRole('textbox', { name: 'Note title' }).fill(title)
  await tab.getByRole('textbox', { name: 'Note', exact: true }).fill(body)
}

test('an idle Atlas tab picks up saved notes and a closed draft cannot overwrite a newer edit', async ({
  page,
  context,
}) => {
  await page.goto('/#notes')
  const other = await context.newPage()
  await other.goto('/#atlas')
  await expect(other.getByRole('textbox', { name: 'Find in Connections' })).toBeVisible()
  await createNote(page, 'Cross-tab observation', 'The first idea.')
  await other.bringToFront()
  await expect(other.locator('.atlas-node').filter({ hasText: 'Cross-tab observation' })).toBeVisible()
  await other.getByRole('button', { name: 'Main notes', exact: true }).click()
  await other
    .locator('.notes-list')
    .getByRole('button', { name: /Cross-tab observation/ })
    .click()
  const edit = (tab: Page) => tab.getByRole('button', { name: 'Edit', exact: true })
  const body = (tab: Page) => tab.getByRole('textbox', { name: 'Note', exact: true })
  await edit(other).click()
  await body(other).fill('Unsaved writing in Atlas.')
  await body(other).press('Escape')
  await edit(page).click()
  await body(page).fill('Newer saved version.')
  await body(page).press('Control+Enter')
  await expect(page.getByText('Main note saved', { exact: true })).toBeVisible()
  await other.bringToFront()
  await expect(other.getByRole('article')).toContainText('Newer saved version.')
  await other.getByRole('button', { name: 'New', exact: true }).click()
  await other.getByRole('button', { name: /Resume main note.*local draft/ }).click()
  await expect(body(other)).toHaveValue('Unsaved writing in Atlas.')
  await body(other).press('Control+Enter')
  await expect(other.getByRole('heading', { name: 'Cross-tab observation (local draft)' })).toBeVisible()
  await page.bringToFront()
  await expect(page.locator('.notes-list')).toContainText('Cross-tab observation (local draft)')
  await expect(page.getByRole('article')).toContainText('Newer saved version.')
})

test('two tabs warn on conflict and can recover the unsaved copy without overwriting', async ({
  page,
  context,
}) => {
  await page.goto('/#notes')
  const other = await context.newPage()
  await other.goto('/#notes')
  await expect(other.getByRole('heading', { name: 'All notes', exact: true })).toBeVisible()
  await holdOpenEditor(other, 'Second copy', 'Keep my edits.')
  await createNote(page, 'First copy', 'Saved locally.')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Restore backup' })).toBeEnabled()
  await other.getByRole('textbox', { name: 'Note', exact: true }).press('Control+Enter')
  const conflict = other.getByRole('alert')
  await expect(conflict).toContainText(/another tab/i)
  await conflict.getByRole('button', { name: 'Backup' }).click()
  await expect(other.getByRole('button', { name: 'Restore backup' })).toBeDisabled()
  const copy = await downloadBackup(other)
  expect(copy.data.notes.some((note) => note.title === 'Second copy')).toBe(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'First copy' })).toBeVisible()
  await expect(page.getByText('Second copy')).toHaveCount(0)
})

test('an empty library stays empty after refresh and still accepts new work', async ({ page }) => {
  await goToDesk(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const remove = page.getByRole('dialog').getByRole('button', { name: 'Remove examples' })
  await remove.click()
  await remove.click()
  await expect(page.getByRole('heading', { name: 'Start with a passage' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Start with a passage' })).toBeVisible()
  await page.getByRole('button', { name: 'View library' }).click()
  await expect(page.getByText(/your library is empty/i)).toBeVisible()
  await page.keyboard.press('g')
  await page.keyboard.press('n')
  await createNote(page, 'First idea', 'Starting from a clean slate.')
  // The heading renders optimistically. Reload only after IndexedDB commits.
  await expect(page.getByText('Main note saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'First idea' })).toBeVisible()
})

test('a stale tab can still recover notes after another tab removes book files', async ({
  page,
  context,
}) => {
  await goToDesk(page)
  const stale = await context.newPage()
  await stale.goto('/#notes')
  await expect(stale.getByRole('heading', { name: 'All notes', exact: true })).toBeVisible()
  await holdOpenEditor(stale, 'Keep this observation', 'The old tab no longer has access to the books.')
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  await settings.click()
  const remove = page.getByRole('dialog').getByRole('button', { name: 'Remove examples' })
  await remove.click()
  await remove.click()
  await expect(page.getByRole('heading', { name: 'Start with a passage' })).toBeVisible()
  await settings.click()
  await expect(page.getByRole('button', { name: 'Restore backup' })).toBeEnabled()
  await stale.getByRole('textbox', { name: 'Note', exact: true }).press('Control+Enter')
  await stale.getByRole('alert').getByRole('button', { name: 'Backup' }).click()
  await stale.getByRole('button', { name: 'Export backup' }).click()
  await expect(stale.getByRole('dialog')).toContainText(/file unavailable/i)
  const recovered = await downloadBackup(stale, 'Download recovery copy')
  expect(recovered.data.books).toHaveLength(0)
  expect(recovered.data.notes.some((note) => note.title === 'Keep this observation')).toBe(true)
  await page.getByLabel('Backup file').setInputFiles(recovered.file)
  await expect(page.getByRole('heading', { name: /Restore backup/ })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Restore backup' }).click()
  await expect(page.getByText('Keep this observation', { exact: true }).first()).toBeVisible()
})

test('Markdown import skips duplicates and exported files preserve wiki destinations', async ({
  page,
}) => {
  const { unzipSync, strFromU8 } = await import('fflate')
  await goToDesk(page)
  const modal = page.getByRole('dialog')
  async function openMarkdown() {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await modal.getByRole('button', { name: /Import or export Markdown/ }).click()
    await expect(modal.getByRole('heading', { name: 'Markdown notes' })).toBeVisible()
  }
  await openMarkdown()
  const md = (title: string, body: string) => ({
    name: title + '.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(body),
  })
  await page
    .getByLabel('Markdown files')
    .setInputFiles([
      md('Northern latitude', '# Northern latitude\n\nSee [[Southern latitude]].'),
      md('Southern latitude', 'Compare with the northern hemisphere.'),
      md('Retrieval practice', 'This duplicate is ignored.'),
    ])
  await expect(modal).toContainText('2 ready · 1 skipped')
  await modal.getByRole('button', { name: 'Import notes' }).click()
  const article = page.getByRole('article')
  await expect(article.getByRole('heading', { name: 'Northern latitude' })).toBeVisible()
  await article.getByRole('button', { name: 'Southern latitude', exact: true }).first().click()
  await expect(article.getByRole('heading', { name: /Backlinks .*1/ })).toBeVisible()
  await openMarkdown()
  const pending = page.waitForEvent('download')
  await modal.getByRole('button', { name: 'Export Markdown', exact: true }).click()
  const zip = unzipSync(await readFile(await (await pending).path()))
  expect(strFromU8(zip['Notes/Northern latitude.md'])).toContain('See [[Southern latitude]].')
  expect(strFromU8(zip['Notes/Southern latitude.md'])).toContain('Compare with the northern hemisphere.')
  expect(strFromU8(zip['Notes/Retrieval practice.md'])).not.toContain('This duplicate is ignored.')
})

test('a version-one IndexedDB library upgrades without losing a source or cards at block boundaries', async ({
  page,
  browserName,
}) => {
  const { pdfFixture } = await import('../reader/fixtures')
  const sample = pdfFixture()
  // Load a static asset to establish the origin before the application opens IndexedDB.
  await page.goto('/sun.svg')
  await page.evaluate(
    async ({ bytes, bufferOnly }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const opening = indexedDB.open('lumen-library', 1)
        opening.onupgradeneeded = () => {
          opening.result.createObjectStore('library')
          opening.result.createObjectStore('books')
        }
        opening.onsuccess = () => resolve(opening.result)
        opening.onerror = () => reject(opening.error)
      })
      const tx = db.transaction(['library', 'books'], 'readwrite')
      const source = { bookId: 'old-book', page: 2, quote: 'Another chance to remember.' }
      const data = {
        books: [
          {
            id: 'old-book',
            title: 'Existing volume',
            author: 'Example',
            format: 'pdf',
            pages: 3,
            page: 1,
            fraction: 0,
            updated: 1000,
          },
        ],
        notes: [
          {
            id: 'old-note',
            title: 'Before the upgrade',
            body: 'An earlier idea.',
            tags: [],
            links: [],
            source,
            created: 1000,
            updated: 1000,
          },
        ],
        cards: Array.from({ length: 257 }, (_, i) => ({
          id: 'old-card-' + i,
          front: 'Prompt ' + i,
          back: 'Answer ' + i,
          deck: 'Old collection',
          created: 1000,
          updated: 1000,
          due: 1000,
        })),
        positions: {},
        highlights: [],
        logs: [],
      }
      tx.objectStore('library').put({ data, revision: 9 }, 'main')
      // Playwright's ephemeral WebKit store rejects Blob values. Exercise the
      // v1 manifest migration with equivalent bytes in that engine. Chromium and
      // Firefox also check the original v1 file representation.
      const pdf = new Uint8Array(bytes)
      const type = 'application/pdf'
      tx.objectStore('books').put(
        bufferOnly ? { bytes: pdf.buffer, type } : new Blob([pdf], { type }),
        'old-book',
      )
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })
      db.close()
    },
    { bytes: Array.from(sample.buffer), bufferOnly: browserName === 'webkit' },
  )
  await page.goto('/#notes/old-note')
  await expect(page.getByRole('heading', { name: 'Before the upgrade' })).toBeVisible()
  await page.getByRole('button', { name: /Existing volume/ }).click()
  await expect(
    page.getByRole('region', { name: 'Reading area' }).getByText('Another chance to remember.'),
  ).toBeVisible()
  // This was a citation check. Adopt page 2 explicitly and verify the
  // migrated position is writable before exercising the card blocks.
  await page.getByRole('button', { name: 'Read from here', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Read from here', exact: true })).toHaveCount(0)
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name: 'Desk' }).click()
  await expect(page.getByRole('heading', { name: '20 flashcards to review' })).toBeVisible()
  await expect(page.getByRole('button', { name: '237 in reserve' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const { data } = await downloadBackup(page)
  expect(data.cards.map((card) => card.id)).toEqual(
    Array.from({ length: 257 }, (_, i) => 'old-card-' + i),
  )
  expect(data.books[0]?.page).toBe(2)
})

test('renaming a book updates its citations and removing it keeps quoted notes and cards', async ({
  page,
}) => {
  await page.goto('/#library')
  await page.getByRole('button', { name: 'Edit The Art of Memory' }).click()
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('An updated title')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit An updated title' })).toBeVisible()
  const nav = page.getByRole('navigation', { name: 'Workspace' })
  await nav.getByRole('button', { name: 'Main notes' }).click()
  const article = page.getByRole('article')
  await expect(article.getByRole('heading', { name: 'Retrieval practice' })).toBeVisible()
  await expect(article.getByRole('button', { name: /An updated title/ })).toBeVisible()
  await nav.getByRole('button', { name: 'Library' }).click()
  await page.getByRole('button', { name: 'Remove An updated title' }).click()
  const modal = page.getByRole('dialog')
  await expect(modal).toContainText(/quoted text/)
  await modal.getByRole('button', { name: 'Remove book' }).click()
  await expect(page.getByRole('button', { name: 'Edit An updated title' })).toHaveCount(0)
  await page.reload()
  await nav.getByRole('button', { name: 'Main notes' }).click()
  await expect(article.getByText(/Book unavailable/)).toBeVisible()
  await expect(article.getByRole('heading', { name: /Flashcards .*1/ })).toBeVisible()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const { data } = await downloadBackup(page)
  const original = data.notes.find((item) => item.title === 'Retrieval practice')
  const card = data.cards.find((item) => item.noteId === original?.id)
  expect(original?.source?.quote).toMatch(/Trying to produce an answer/)
  expect(card?.source?.quote).toBe(original?.source?.quote)
  expect(data.books.some((book) => book.id === original?.source?.bookId)).toBe(false)
})
