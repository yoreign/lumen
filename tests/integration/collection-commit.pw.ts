import type { Page } from '@playwright/test'
import { epubFixture, pdfFixture } from '../reader/fixtures'
import { downloadBackup } from './download'
import { createNote, expect, test } from './harness'

test.describe.configure({ timeout: 90_000 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })
const added = '2 books added to library'

async function snapshot(page: Page) {
  await button(page, 'Settings').click()
  await expect(button(page, 'Restore backup')).toBeEnabled()
  const copy = await downloadBackup(page)
  await page.keyboard.press('Escape')
  return copy
}

async function stageBooks(page: Page) {
  const files = [pdfFixture(), epubFixture()]
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(files)
  await expect(button(page, 'Add 2 books')).toBeEnabled({ timeout: 40_000 })
  return files
}

// Fail one IndexedDB request without changing the app or claiming real disk space.
async function rejectWrite(page: Page, group: 'books' | 'notes' | 'cards', at = 1) {
  await page.evaluate(
    ({ group, at }) => {
      const put = IDBObjectStore.prototype.put
      let count = 0
      IDBObjectStore.prototype.put = function (value, key) {
        const matches =
          group === 'books'
            ? this.name === 'books'
            : this.name === 'parts' && Array.isArray(key) && key[0] === group
        if (matches && ++count === at) {
          IDBObjectStore.prototype.put = put
          throw new DOMException('No more space.', 'QuotaExceededError')
        }
        return put.call(this, value, key)
      }
    },
    { group, at },
  )
}

async function checkFailure(page: Page, message: string, success: string) {
  await expect(heading(page, message)).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    /previous library is intact.*storage/i,
  )
  await expect(page.getByText(success, { exact: true })).toHaveCount(0)
  await page.reload()
}

// Hold the revision store in an earlier read transaction. The write cannot
// commit until we release the reader, regardless of machine or disk speed.
async function withBlockedWrite(page: Page, check: () => Promise<void>) {
  const reader = await page.evaluateHandle(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('lumen-library')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const revision = db.transaction('revision').objectStore('revision')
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

async function commitCollection(page: Page, action: string, message: string, hidden: string) {
  await withBlockedWrite(page, async () => {
    await button(page, action).click()
    const busy = page.getByRole('status').filter({ hasText: message })
    await expect(busy).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(busy).toBeVisible()
    await expect(page.getByText(hidden, { exact: true })).toHaveCount(0)
    await expect(button(page, 'Settings')).toHaveCount(0)
  })
}

test('removing and adding examples wait for commit and preserve personal work across immediate reloads', async ({
  page,
}) => {
  await page.goto('/#notes')
  await createNote(page, 'Field log', 'A personal observation.')
  await expect(page.getByText('Note saved', { exact: true })).toBeVisible()
  await page.goto('/#library')
  const files = await stageBooks(page)
  await button(page, 'Add 2 books').click()
  await expect(page.getByText(added, { exact: true })).toBeVisible()
  const before = await snapshot(page)
  const personal = before.data.books.slice(0, 2)
  const note = before.data.notes.find((n) => n.title === 'Field log')
  expect(note).toBeDefined()
  for (const [action, title] of [
    ['Remove examples', 'Build your first deck'],
    ['Add examples', '12 cards to review'],
  ]) {
    await button(page, 'Settings').click()
    await button(page, action).click()
    await commitCollection(page, action, 'Updating examples', title)
    await expect(heading(page, title)).toBeVisible()
    await page.reload()
    await expect(heading(page, title)).toBeVisible()
    const after = await snapshot(page)
    expect(after.data.notes).toContainEqual(note)
    expect(after.data.books.slice(0, 2)).toEqual(personal)
    for (const [i, book] of personal.entries())
      expect(
        Buffer.from(await after.files[book.id].arrayBuffer()).equals(files[i].buffer),
        book.title,
      ).toBe(true)
  }
})

test('a newer save in a different tab cancels a pending example removal', async ({ page, context }) => {
  await page.goto('/')
  await button(page, 'Settings').click()
  await button(page, 'Remove examples').click()
  await expect(heading(page, 'Remove example library?')).toBeVisible()
  const editor = await context.newPage()
  await editor.goto('/#notes')
  await createNote(editor, 'Newer observation', 'This belongs to the other tab.')
  const latest = await snapshot(editor)
  await page.bringToFront()
  await button(page, 'Remove examples').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Examples could not be updated')
  await expect(dialog.getByRole('alert')).toContainText(/library changed/i)
  await page.reload()
  expect((await snapshot(page)).data).toEqual(latest.data)
})

test('batch import reports success only when all files can survive an immediate reload', async ({
  page,
}) => {
  await page.goto('/#library')
  const before = await snapshot(page)
  const files = await stageBooks(page)
  await commitCollection(page, 'Add 2 books', 'Saving your books', added)
  await expect(page.getByText(added, { exact: true })).toBeVisible()
  await page.reload()
  const after = await snapshot(page)
  expect({ ...after.data, books: after.data.books.slice(2) }).toEqual(before.data)
  for (const [i, file] of files.entries())
    expect(
      Buffer.from(await after.files[after.data.books[i].id].arrayBuffer()).equals(file.buffer),
      file.name,
    ).toBe(true)
})

test('a quota error on the second file rolls back the complete batch, including the first file', async ({
  page,
}) => {
  await page.goto('/#library')
  const before = await snapshot(page)
  await stageBooks(page)
  // Metadata and the first file have already been queued when this throws.
  await rejectWrite(page, 'books', 2)
  await button(page, 'Add 2 books').click()
  await checkFailure(page, 'Books could not be added', added)
  const after = await snapshot(page)
  expect(after.data).toEqual(before.data)
  // An export only reads referenced files, so inspect the store for orphaned bytes too.
  const keys = await page.evaluate(
    () =>
      new Promise<IDBValidKey[]>((resolve, reject) => {
        const request = indexedDB.open('lumen-library')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const files = db.transaction('books').objectStore('books').getAllKeys()
          db.close()
          files.onerror = () => reject(files.error)
          files.onsuccess = () => resolve(files.result)
        }
      }),
  )
  expect(keys.sort()).toEqual(Object.keys(before.files).sort())
})

for (const group of ['notes', 'cards'] as const) {
  test(
    (group === 'notes' ? 'Markdown' : 'Card') +
      ' import rolls back on failure and reports success only after a retry commits',
    async ({ page }) => {
      const notes = group === 'notes'
      const action = notes ? 'Import notes' : 'Import 2 cards'
      const success = notes ? '1 note imported' : '2 cards imported'
      async function prepare() {
        if (notes) {
          await button(page, 'Import or export Markdown').click()
          await page.getByLabel('Markdown files').setInputFiles({
            name: 'River bank.md',
            mimeType: 'text/markdown',
            buffer: Buffer.from('New notes on water level.'),
          })
        } else {
          await button(page, 'Import or export cards').click()
          await page.getByLabel('Card file').setInputFiles({
            name: 'river.tsv',
            mimeType: 'text/plain',
            buffer: Buffer.from(
              'Front\tBack\tDeck\nOne more than four?\tFive\tChecks\nOne more than five?\tSix\tChecks\n',
            ),
          })
        }
        await expect(button(page, action)).toBeEnabled()
      }

      await page.goto(notes ? '/#notes' : '/#cards')
      const before = await snapshot(page)
      await prepare()
      await rejectWrite(page, group)
      await button(page, action).click()
      await checkFailure(
        page,
        notes ? 'Notes could not be imported' : 'Cards could not be imported',
        success,
      )
      expect((await snapshot(page)).data).toEqual(before.data)

      await prepare()
      await commitCollection(page, action, notes ? 'Saving your notes' : 'Saving your cards', success)
      await expect(page.getByText(success, { exact: true })).toBeVisible()
      await page.reload()
      const after = await snapshot(page)
      if (notes)
        expect(after.data.notes.at(-1)).toMatchObject({
          title: 'River bank',
          body: 'New notes on water level.',
        })
      else expect(after.data.cards.slice(-2).map((c) => c.back)).toEqual(['Five', 'Six'])
      expect({ ...after.data, [group]: after.data[group].slice(0, before.data[group].length) }).toEqual(
        before.data,
      )
    },
  )
}

for (const submitSecond of [true, false]) {
  const outcome = submitSecond
    ? 'a second save leaves no extra draft'
    : 'Escape keeps the second edit attached'
  test('reopening an existing note while its first edit is saving • ' + outcome, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 680 })
    await page.goto('/#notes/idea-0')
    const edit = button(page, 'Edit')
    const body = page.getByRole('textbox', { name: 'Note', exact: true })
    const status = page.getByRole('status').filter({ hasText: 'Saving… Keep this tab open.' })
    const saved = page.getByText('Note saved', { exact: true })
    const first = 'First observation about recall.'
    const second = 'Revised observation about recall.'
    await edit.click()
    await body.fill(first)
    await withBlockedWrite(page, async () => {
      await body.press('Control+Enter')
      await expect(status).toBeInViewport()
      await edit.click()
      await expect(body).toHaveValue(first)
      await body.fill(second)
      await body.press(submitSecond ? 'Control+Enter' : 'Escape')
      await expect(status).toBeVisible()
      await expect(saved).toHaveCount(0)
    })
    await expect(status).toHaveCount(0)
    await page.reload()
    const article = page.getByRole('article')
    await expect(article).toContainText(submitSecond ? second : first)
    await button(page, 'New').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: /^New note/ })).toBeVisible()
    const resume = dialog.getByRole('button', { name: /^Resume note/ })
    await expect(resume).toHaveCount(submitSecond ? 0 : 1)
    if (submitSecond) return
    await resume.click()
    await expect(heading(page, 'Edit note')).toBeVisible()
    await expect(body).toHaveValue(second)
    await body.press('Control+Enter')
    await expect(saved).toBeVisible()
    await page.reload()
    await expect(article).toContainText(second)
  })
}

test('cancelling a later edit preserves the recovery copy of an earlier failed save', async ({
  page,
}) => {
  await page.goto('/#notes/idea-0')
  const edit = button(page, 'Edit')
  const body = page.getByRole('textbox', { name: 'Note', exact: true })
  const first = 'The first edit is still waiting for storage.'
  await edit.click()
  await body.fill(first)
  await rejectWrite(page, 'notes')
  await body.press('Control+Enter')
  await expect(page.getByRole('alert')).toContainText('Couldn’t save.')
  await edit.click()
  await expect(body).toHaveValue(first)
  await body.fill('Discard this change only.')
  await button(page, 'Cancel').click()
  await expect(page.getByRole('article')).toContainText(first)

  // Simulate leaving before Retry. The failed save is absent from IndexedDB
  // but the user should still be able to resume it in the same tab.
  page.once('dialog', (prompt) => prompt.accept())
  await page.reload()
  await expect(heading(page, 'Retrieval practice')).toBeVisible()
  await expect(page.getByRole('article')).not.toContainText(first)
  await edit.click()
  await expect(body).toHaveValue(first)
  await body.press('Control+Enter')
  await expect(page.getByText('Note saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('article')).toContainText(first)
})
