import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { pdfFixture } from '../reader/fixtures'
import { downloadBackup } from './download'
import { createNote, expect, goToDesk, test } from './harness'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const draftTitle = 'An unfinished thought'
const draftBody = 'This draft belongs to the old collection.'
const erase = 'Erase library and start fresh'

// Run only the suite's build on a disposable origin. Never stop the shared Playwright
// server or target a user's port, and bind to that same origin after the restart.
async function serve(port = '0') {
  const directory = test.info().config.webServer?.command.match(/--dir\s+(\.cache\/[\w./-]+)/)?.[1]
  if (!directory) throw Error('Expected the integration suite to serve an isolated build')
  const script = fileURLToPath(new URL('../../serve.mjs', import.meta.url))
  const child = spawn(process.execPath, [script, '--dir', directory, '--port', port], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  async function stop() {
    if (child.exitCode !== null || child.signalCode !== null) return
    const done = once(child, 'exit')
    child.kill()
    await done
  }
  try {
    const lines = createInterface({ input: child.stdout })
    for await (const line of lines) {
      const url = line.match(/^Lumen is ready at (http:\/\/127\.0\.0\.1:\d+\/)$/)?.[1]
      if (url) return { url, stop }
    }
    throw Error('Isolated Lumen server exited without printing its address')
  } catch (error) {
    await stop()
    throw error
  }
}

async function leaveDraft(p: Page) {
  await p.keyboard.press('n')
  await field(p, 'Note title').fill(draftTitle)
  await field(p, 'Note').fill(draftBody)
  await p.keyboard.press('Escape')
  await expect(button(p, 'New')).toHaveAccessibleDescription(/1 unfinished draft/)
}

async function confirmFresh(p: Page) {
  await button(p, 'Settings').click()
  await p.getByText('Start fresh', { exact: true }).click()
  await button(p, 'Clear local library…').click()
  await expect(p.getByRole('heading', { name: 'Start with an empty library?' })).toBeVisible()
}

async function snapshot(p: Page) {
  await button(p, 'Settings').click()
  await expect(button(p, 'Restore backup')).toBeEnabled()
  const saved = await downloadBackup(p)
  await p.keyboard.press('Escape')
  return saved
}

async function verifyCopy(p: Page, saved: Awaited<ReturnType<typeof snapshot>>) {
  const copy = await snapshot(p)
  expect(copy.data).toEqual(saved.data)
  for (const [id, blob] of Object.entries(saved.files))
    expect(Buffer.from(await copy.files[id].arrayBuffer())).toEqual(
      Buffer.from(await blob.arrayBuffer()),
    )
}

test('Start fresh clears old study work once, then keeps a graded passage through a server restart and restore', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(120_000)
  let server = await serve()
  const { url } = server
  const pdf = pdfFixture()
  const quote = 'Letters become landmarks.'
  const comment = 'Letters mark locations when a page has a distinctive layout.'
  const title = 'Distinctive initials make a page easier to navigate'
  const front = 'What serves as a landmark in the passage?'
  const back = 'A letter on the page.'
  try {
    await test.step('Cancel once, then clear a saved exercise and an unfinished draft', async () => {
      await page.goto(url + '?theme=moonlight')
      await button(page, 'Daily review plan').click()
      await page.getByLabel('Custom limit').fill('3')
      await button(page, 'Save plan').click()
      await expect(page.getByRole('heading', { name: '3 flashcards to review' })).toBeVisible()
      await page.evaluate(() => localStorage.setItem('unrelated', 'keep'))
      await page.goto(url + '#flow/idea-0')
      await page.getByRole('button', { name: /Start session/ }).click()
      await page.getByRole('button', { name: /Hide note/ }).click()
      await field(page, 'Your explanation').fill('A paused exercise in the previous library.')
      expect((await snapshot(page)).data.flow?.draft).toContain('paused exercise')
      await page.goto(url + '#desk')
      await expect(button(page, 'Daily review plan')).toBeVisible()
      await leaveDraft(page)
      await confirmFresh(page)
      await button(page, 'Cancel').click()
      await expect(button(page, 'New')).toHaveAccessibleDescription(/1 unfinished draft/)
      await confirmFresh(page)
      await button(page, erase).click()
      await expect(page.getByText('Fresh library ready', { exact: true })).toBeVisible()
      await page.reload()
      await expect(button(page, 'View library')).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-appearance', 'moonlight')
      expect(await page.evaluate(() => localStorage.getItem('unrelated'))).toBe('keep')
      await expect(button(page, 'New')).not.toHaveAccessibleDescription(/unfinished draft/)
      const empty = await snapshot(page)
      expect(empty.data).toMatchObject({
        dailyNew: 3,
        books: [],
        notes: [],
        highlights: [],
        cards: [],
        logs: [],
      })
      expect(empty.data.flow).toBeUndefined()
      expect(empty.files).toEqual({})
    })

    await test.step('Import a PDF, highlight one line and write a linked main note and flashcard', async () => {
      await button(page, 'View library').click()
      await button(page, 'Import book').click()
      await page.getByLabel('Import book file').setInputFiles(pdf)
      await expect(button(page, 'Select text')).toBeVisible({ timeout: 15_000 })
      await page.keyboard.press('s')
      await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Shift+h')
      await expect(page.getByText('Saved to this book’s reference note')).toBeVisible()
      await page.keyboard.press('m')
      await field(page, 'Margin comment').fill(comment)
      await page.keyboard.press('Control+Enter')
      await button(page, 'Open saved reference entry').click()
      await expect(page.getByRole('article')).toContainText(quote)
      await button(page, 'Create flashcard').click()
      await field(page, 'Front').fill(front)
      await field(page, 'Back').fill(back)
      await page.keyboard.press('Control+Enter')
      await expect(page.getByRole('article').getByRole('button', { name: front })).toBeVisible()
      await page.keyboard.press('x')
      await field(page, 'Note title').fill(title)
      await field(page, 'Note').fill('A large letter gives the eye a place to return to.')
      await page.keyboard.press('Control+Enter')
      await expect(page.getByRole('article').getByRole('heading', { name: title })).toBeVisible()
    })

    const saved =
      await test.step('Grade the flashcard and check the exact saved source and schedule', async () => {
        await page.goto(url + '#desk')
        await expect(page.getByRole('heading', { name: '1 flashcard to review' })).toBeVisible()
        await page.keyboard.press('Space')
        const review = page.getByRole('region', { name: 'Review' })
        await expect(review).toContainText(front)
        await expect(review).not.toContainText(back)
        await page.keyboard.press('Space')
        await expect(review).toContainText(back)
        await page.keyboard.press('4')
        await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
        await button(page, 'Done').click()
        const saved = await snapshot(page)
        const { data, files } = saved
        expect(data.books).toHaveLength(1)
        const bookId = data.books[0].id
        expect(Buffer.from(await files[bookId].arrayBuffer())).toEqual(pdf.buffer)
        expect(data.notes).toHaveLength(2)
        const entry = data.notes.find((n) => n.role === 'reference')!
        expect(entry.body).toBe(comment)
        expect(data.highlights).toMatchObject([{ bookId, entryId: entry.id, page: 1, quote }])
        const source = entry.source!
        expect(source).toMatchObject({
          bookId,
          page: 1,
          quote,
          entryId: entry.id,
          highlightId: data.highlights[0].id,
        })
        expect(data.notes.find((n) => n.title === title)).toMatchObject({ source })
        expect(data.cards).toMatchObject([{ front, back, source, schedule: { reps: 1 } }])
        expect(data.logs).toMatchObject([{ cardId: data.cards[0].id, grade: 4, introduced: true }])
        expect(data.cards[0].due).toBeGreaterThan(data.logs[0].at)
        return saved
      })

    await test.step('Reload and open the same library in a second tab', async () => {
      await page.reload()
      await verifyCopy(page, saved)
      const second = await context.newPage()
      await second.goto(url)
      await expect(second.locator('html')).toHaveAttribute('data-appearance', 'moonlight')
      await verifyCopy(second, saved)
      await second.close()
    })
    await test.step('Stop and restart the isolated server on its original port', async () => {
      await page.goto('about:blank')
      await server.stop()
      await expect(fetch(url)).rejects.toThrow()
      server = await serve(new URL(url).port)
      expect(server.url).toBe(url)
      expect((await page.goto(url))?.ok()).toBe(true)
      await verifyCopy(page, saved)
    })
    await test.step('Restore the download in a completely separate profile and reload', async () => {
      const fresh = await browser.newContext()
      try {
        const restored = await fresh.newPage()
        await restored.goto(url)
        await button(restored, 'Settings').click()
        await restored.getByLabel('Backup file').setInputFiles(saved.file)
        await expect(restored.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
        await button(restored, 'Restore backup').click()
        await expect(restored.getByText('Backup loaded', { exact: true })).toBeVisible()
        await restored.reload()
        await verifyCopy(restored, saved)
      } finally {
        await fresh.close()
      }
    })
  } finally {
    await server.stop()
  }
})

for (const failure of ['full storage', 'another tab saving'] as const) {
  test(`Start fresh stops on ${failure}, retaining the latest library, attachments and draft`, async ({
    page,
    context,
  }) => {
    await goToDesk(page)
    await leaveDraft(page)
    let saved = await snapshot(page)
    expect(Object.keys(saved.files).length).toBeGreaterThan(0)
    await confirmFresh(page)
    if (failure === 'full storage') {
      // Fail late, after block deletions are queued, to check transaction rollback.
      await page.evaluate(() => {
        const remove = IDBObjectStore.prototype.delete
        IDBObjectStore.prototype.delete = function (key) {
          if (this.name === 'books') {
            IDBObjectStore.prototype.delete = remove
            throw new DOMException('No more space.', 'QuotaExceededError')
          }
          return remove.call(this, key)
        }
      })
    } else {
      const other = await context.newPage()
      await other.goto('/#notes')
      await createNote(other, 'Saved after confirmation opened', 'Keep this newer revision.')
      saved = await snapshot(other)
      await other.close()
      await page.bringToFront()
    }
    await button(page, erase).click()
    await expect(page.getByRole('heading', { name: 'Library could not be cleared' })).toBeVisible()
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
      failure === 'full storage' ? 'previous library is intact' : 'library changed',
    )
    await button(page, 'Close message').click()
    await page.reload()
    await verifyCopy(page, saved)
    await button(page, 'New').click()
    await page.getByRole('button', { name: /^Resume main note/ }).click()
    await expect(field(page, 'Note title')).toHaveValue(draftTitle)
    await expect(field(page, 'Note')).toHaveValue(draftBody)
  })
}
