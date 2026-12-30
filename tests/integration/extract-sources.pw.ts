import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { seed } from '../../src/seed'
import { ensureEntry, withSources } from '../../src/zettel/references'
import { downloadBackup } from './download'
import { expect, test } from './harness'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const box = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const citations = (page: Page) => dialog(page).locator('.source-snippet')
const quotes = ['A first observation.', 'A second reading.', 'A later test.']
const body = 'Read.[^1]\n\nRevisit.[^2]\n\nTry it again.[^3] Review.[^2]\n\nMy own observation.'

async function load(page: Page) {
  const { data, files } = seed()
  const a = ensureEntry(data, { bookId: 'guide-0', page: 1, quote: quotes[0] })
  const b = ensureEntry(a.data, { bookId: 'guide-1', page: 1, quote: quotes[1] })
  const c = ensureEntry(b.data, { bookId: 'guide-1', page: 2, quote: quotes[2] })
  const sources = [a.source, b.source, c.source]
  c.data.notes[0] = withSources({ ...c.data.notes[0], body }, sources)
  const archive = await exportBackup(c.data, async (id) => files[id])
  await page.goto('/#desk')
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'extract.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.goto('/#notes/idea-0')
  await expect(button(page, 'Extract idea')).toBeVisible()
  return sources
}

async function selectParagraph(page: Page, i: number) {
  await page
    .getByRole('article')
    .locator(':scope > .prose > p')
    .nth(i)
    .evaluate((p) => {
      const selection = document.getSelection()!
      const range = document.createRange()
      range.selectNodeContents(p)
      selection.removeAllRanges()
      selection.addRange(range)
    })
}

test('a cited extraction keeps the correct passage through writing, draft recovery and saving', async ({
  page,
}) => {
  const sources = await load(page)
  await page.setViewportSize({ width: 360, height: 740 })
  await button(page, 'Extract idea').click()
  await dialog(page).locator('.passage-options > button').nth(1).click()
  await expect(box(page, 'Note')).toHaveValue('Revisit.[^1]')
  await expect(citations(page)).toHaveText([quotes[1]])
  await expect(page.getByRole('checkbox', { name: /Keep book citation/ })).toHaveCount(0)
  const title = 'Reading a second time'
  const text = 'My own reading raises a question.[^1]'
  await box(page, 'Note title').fill(title)
  await box(page, 'Note').fill(text)
  await page.keyboard.press('Escape')
  await page.reload()
  await button(page, 'New').click()
  await dialog(page)
    .getByRole('button', { name: /Resume main note.*Reading a second time/ })
    .click()
  await expect(box(page, 'Note')).toHaveValue(text)
  await expect(citations(page)).toHaveText([quotes[1]])
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await button(page, 'Toggle sidebar').click()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes.find((n) => n.title === title)).toMatchObject({
    body: text,
    links: ['idea-0'],
    source: sources[1],
    sources: [sources[1]],
  })
  expect(data.notes.find((n) => n.id === 'idea-0')).toMatchObject({ body, sources })
})

test('rendered citation numbers remain markers in an idea and never become a flashcard answer', async ({
  page,
}) => {
  await load(page)
  await selectParagraph(page, 2)
  await page.keyboard.press('x')
  await expect(box(page, 'Note')).toHaveValue('Try it again.[^2] Review.[^1]')
  await expect(citations(page)).toHaveText(quotes.slice(1))
  await expect(
    dialog(page).getByRole('checkbox', { name: /Replace the original passage/ }),
  ).toBeVisible()
  await button(page, 'Cancel').click()
  await selectParagraph(page, 2)
  await button(page, 'Create flashcard').click()
  await expect(box(page, 'Back')).toHaveValue('Try it again. Review.')
  await expect(page.getByLabel('Use for this flashcard')).toHaveValue('selection')
})

test('an uncited paragraph keeps all sources available for individual removal', async ({ page }) => {
  await load(page)
  await button(page, 'Extract idea').click()
  await dialog(page).locator('.passage-options > button').last().click()
  await expect(citations(page)).toHaveText(quotes)
  await button(page, 'Remove source 2').click()
  await button(page, 'Remove from draft').click()
  await expect(citations(page)).toHaveText([quotes[0], quotes[2]])
  await expect(box(page, 'Note')).toHaveValue('My own observation.')
  await expect(page.getByRole('checkbox', { name: /Keep book citation/ })).toHaveCount(0)
})

test('a diagram can cite the chosen passage without replacing the handwritten answer', async ({
  page,
}) => {
  const sources = await load(page)
  await button(page, 'Show in Connections').click()
  await button(page, 'Diagram flashcard').click()
  await button(page, 'Open flashcard editor').click()
  const select = dialog(page).getByLabel('Flashcard source')
  await expect(select).toHaveValue('note')
  await expect(button(page, 'Unlink source')).toHaveCount(0)
  const answer = 'This is my own answer.'
  await box(page, 'Back').fill(answer)
  await select.selectOption('2')
  await expect(box(page, 'Back')).toHaveValue(answer)
  await expect(button(page, 'Unlink source')).toBeVisible()
  await select.selectOption('note')
  await expect(button(page, 'Unlink source')).toHaveCount(0)
  await select.selectOption('1')
  await expect(box(page, 'Back')).toHaveValue(answer)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.cards.find((card) => card.deck === 'Map recall')).toMatchObject({
    back: answer,
    noteId: 'idea-0',
    source: sources[1],
  })
})

test('a hidden branch with multiple sources defaults to a link to that main note alone', async ({
  page,
}) => {
  await load(page)
  await page.goto('/#atlas/idea-1')
  await button(page, 'Diagram flashcard').click()
  await button(page, 'Branch').click()
  await dialog(page).getByLabel('Hidden branch').selectOption('idea-0')
  await button(page, 'Open flashcard editor').click()
  await expect(dialog(page).getByLabel('Flashcard source')).toHaveValue('note')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const diagram = data.cards.find((card) => card.deck === 'Map recall')
  expect(diagram?.noteId).toBe('idea-0')
  expect(diagram?.source).toBeUndefined()
})
