import { exportBackup } from '../../src/backup'
import { seed } from '../../src/seed'
import { downloadBackup } from './download'
import { expect, test } from './harness'

test('a legacy recall question and links survive rewriting a reference comment in both editors', async ({
  page,
}) => {
  const { data, files } = seed()
  const prompt = 'How could I test the next measure without the score?'
  const title = 'Practicing without the score'
  const created = Date.now()
  data.notes.push({
    id: 'legacy',
    role: 'reference',
    title,
    body: 'Read through once.',
    source: { bookId: 'guide-0', page: 4, quote: '', entryId: 'legacy' },
    question: prompt,
    links: ['idea-0'],
    tags: ['Mix'],
    created,
    updated: created,
  })
  const backup = await exportBackup(data, async (id) => files[id])
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'legacy.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await backup.arrayBuffer()),
  })
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.goto('/#reader/guide-0')
  await expect(page.getByRole('button', { name: 'Select text', exact: true })).toBeVisible()
  await page.keyboard.press('m')
  const margin = page.getByRole('form', { name: 'Margin comment' })
  const body = margin.getByRole('textbox', { name: 'Margin comment', exact: true })
  await page
    .locator('.reader-quote[data-entry-id=legacy]')
    .getByRole('button', { name: 'Edit comment' })
    .click()
  await expect(body).toHaveValue('Read through once.')
  await body.fill('Following a score is not the same as remembering the next measure.')
  await margin.getByRole('button', { name: 'Full editor' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Note title')).toHaveCount(0)
  await expect(dialog.getByLabel('Topics', { exact: true })).toHaveValue('#mix')
  await dialog.getByLabel('Comment', { exact: true }).fill('Play from memory.')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(body).toHaveValue('Play from memory.')
  await body.clear()
  await expect(page.locator('#new-drafts')).toContainText('1 unfinished')
  await margin.getByRole('textbox', { name: 'Topics', exact: true }).fill('#music #practice')
  await body.fill('Put the score away. Play, compare, and repeat.')
  await body.press('Control+Enter')
  await page.getByRole('button', { name: 'Open saved reference entry', exact: true }).click()
  const article = page.getByRole('article')
  await expect(article).toContainText(prompt)
  await page.reload()
  await expect(article).toContainText(prompt)
  await expect(article).toContainText('#music')
  await expect(article).toContainText('#practice')
  await expect(article).not.toContainText(title)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const saved = (await downloadBackup(page)).data.notes.find((n) => n.id === 'legacy')
  expect(saved).toMatchObject({
    role: 'reference',
    title,
    question: prompt,
    links: ['idea-0'],
    tags: ['music', 'practice'],
    body: 'Put the score away. Play, compare, and repeat.',
  })
  await page.keyboard.press('Escape')
  await article.getByRole('button', { name: 'Create flashcard' }).click()
  await expect(dialog.getByLabel('Front', { exact: true })).toHaveValue(prompt)
})

test('a repeated search target clears an unrelated query while keeping its topic', async ({ page }) => {
  await page.goto('/#notes')
  await page
    .getByRole('complementary', { name: 'Sidebar' })
    .getByRole('button', { name: /^memory/ })
    .click()
  const topic = page.getByRole('heading', { name: 'memory', exact: true })
  await expect(topic).toBeVisible()
  const target = 'Retrieval practice'
  await page
    .locator('.notes-list')
    .getByRole('button', { name: /^Retrieval practice/ })
    .click()
  const title = page.getByRole('article').getByRole('heading', { level: 1 })
  await expect(title).toHaveText(target)
  await expect(page).toHaveURL(/#notes\/idea-0$/)
  const depth = await page.evaluate(() => history.length)
  const local = page.getByRole('textbox', { name: 'Search notes' })
  await local.fill('Retrieval cues')
  await expect(title).toHaveText('Retrieval cues')
  await local.blur()
  await page.keyboard.press('Control+k')
  const prompt = page.getByRole('dialog').getByRole('textbox').first()
  await prompt.fill('note: ' + target)
  await prompt.press('Enter')
  await expect(title).toHaveText(target)
  await expect(local).toHaveValue('')
  await expect(topic).toBeVisible()
  expect(await page.evaluate(() => history.length)).toBe(depth)
  await page.keyboard.press('n')
  await expect(page.getByLabel('Tags', { exact: true })).toHaveValue('#memory')
})

test('composition keys cannot accept a wiki completion until the IME has finished', async ({ page }) => {
  await page.goto('/#notes')
  await page.getByRole('button', { name: 'New main note', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  const input = dialog.getByRole('textbox', { name: 'Note', exact: true })
  const prefix = '記憶 [[Retrieval'
  await input.fill(prefix)
  const choice = dialog.locator('.selected').first()
  const first = await choice.innerText()
  const held = await input.evaluate((el) =>
    ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].map((key) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, isComposing: true }),
      ),
    ),
  )
  expect(held).toEqual([true, true, true, true])
  await expect(input).toHaveValue(prefix)
  await expect(choice).toHaveText(first)
  await expect(input).toBeFocused()
  await input.press('Enter')
  await expect(input).toHaveValue('記憶 [[' + first + ']]')
})
