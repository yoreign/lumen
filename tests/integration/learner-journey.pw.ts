import type { Page } from '@playwright/test'
import { pdfFixture } from '../reader/fixtures'
import { downloadBackup } from './download'
import { expect, goToDesk, test } from './harness'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const article = (p: Page) => p.getByRole('article')
const selected = (p: Page) => p.getByRole('complementary', { name: 'Selected step' })
const quote = 'Letters become landmarks.'
const gloss = 'The author compares letters on a page with landmarks on a route.'
const front = 'What serves as a landmark in the passage?'
const back = 'Letters on the page.'
const claim = 'A distinctive letter can mark a location'
const second = 'Identical landmarks make poor directions'
const map = 'What makes a useful landmark?'
const connection = 'A cue needs to distinguish one place from another'
const synthesis = 'Designing a useful page index'
const draft = 'I would give each section a different initial so a reader can locate it quickly.'

async function saveMainNote(p: Page, title: string, body: string) {
  await field(p, 'Note title').fill(title)
  const text = field(p, 'Note')
  await text.fill(body)
  await text.press('Control+Enter')
  await expect(p.getByRole('dialog')).toBeHidden()
}

async function followCitation(p: Page) {
  const note = article(p)
  await expect(note.getByRole('heading', { name: synthesis })).toBeVisible()
  await expect(note).toContainText(draft)
  await expect(note).toContainText('Linked notes · 3')
  // The step appears in the outline and again in Supports, but represents one link.
  await expect(note.getByRole('heading', { name: 'Supports' })).toBeVisible()
  const cited = note.getByRole('listitem').getByRole('button', { name: claim, exact: true })
  await expect(cited).toHaveCount(2)
  await cited.last().click()
  await expect(note.getByRole('heading', { name: claim })).toBeVisible()
  await expect(note).toContainText(gloss)
  await note.getByRole('button', { name: 'Open reference entry' }).click()
  const book = p.getByRole('region', { name: 'Reference note' })
  const entry = book.getByRole('listitem').filter({ hasText: quote })
  await expect(entry).toContainText(gloss)
  await book.getByRole('button', { name: 'Flashcards 1' }).click()
  await expect(book.getByRole('button', { name: front })).toBeVisible()
  await book.getByRole('button', { name: 'Reference entries 1' }).click()
  await entry.getByRole('button', { name: 'Page 1' }).click()
  await expect(p.getByRole('region', { name: 'Reading area' })).toContainText(quote)
  // Page 1 has two selectable lines. A mere page jump would lose the precise citation.
  await expect
    .poll(() =>
      p.evaluate(() => Array.from(CSS.highlights.get('reader-target') ?? [], (r) => r.toString())),
    )
    .toEqual([quote])
}

test('a PDF annotation becomes a reviewed card, mapped argument and recoverable synthesis', async ({
  page: p,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000)
  const pdf = pdfFixture()
  await test.step('Read a personal PDF in an empty library and annotate the second line', async () => {
    await goToDesk(p)
    await button(p, 'Settings').click()
    await button(p, 'Remove examples').click()
    await button(p, 'Remove examples').click()
    await expect(p.getByRole('heading', { name: 'Start with a passage' })).toBeVisible()
    await button(p, 'View library').click()
    await button(p, 'Import book').click()
    await p.getByLabel('Import book file').setInputFiles(pdf)
    await expect(p.getByRole('region', { name: 'Reading area' }).getByText(quote)).toBeVisible()
    await expect(button(p, 'Select text')).toBeVisible()
    await p.keyboard.press('s')
    await expect(p.getByRole('group', { name: 'Passage actions' })).toBeVisible()
    await p.keyboard.press('ArrowDown')
    await p.keyboard.press('Shift+h')
    await expect(p.getByText(/Saved to this book’s reference note/)).toBeVisible()
    await button(p, 'Margin').click()
    await button(p, 'Edit reference entry').click()
    await expect(p.getByRole('dialog')).toContainText(quote)
    await expect(field(p, 'Comment')).toBeFocused()
    await field(p, 'Comment').fill(gloss)
    const topics = p.getByRole('dialog').getByLabel('Topics', { exact: true })
    await topics.fill('#navigation #letter forms')
    await topics.press('Control+Enter')
    await p.locator('.reader-linked').filter({ hasText: gloss }).click()
    await expect(article(p)).toContainText('Reference entry')
    await expect(article(p)).toContainText('#letter forms')
  })

  await test.step('Edit a card independently and develop the reference into a claim', async () => {
    await button(p, 'Create flashcard').click()
    await expect(field(p, 'Back')).toHaveValue(gloss)
    await field(p, 'Front').fill(front)
    await field(p, 'Back').fill(back)
    await field(p, 'Back').press('Control+Enter')
    await expect(article(p).getByRole('button', { name: front })).toBeVisible()
    await p.keyboard.press('x')
    await expect(p.getByRole('dialog')).toContainText(gloss)
    await saveMainNote(p, claim, 'A large initial can help me find the start of a section.')
    await expect(article(p).getByRole('heading', { name: claim })).toBeVisible()
    await expect(article(p)).toContainText(quote)
  })

  await test.step('Build a map, then grade the card linked through the shared passage', async () => {
    await p.keyboard.press('t')
    await button(p, 'New map').click()
    await p.getByRole('button', { name: /^Structure note Develop/ }).click()
    await field(p, 'Map title').fill(map)
    await button(p, 'Create structure note').click()
    await expect(selected(p)).toContainText(claim)
    await button(p, 'Add main notes').click()
    await button(p, 'Write a new main note').click()
    await saveMainNote(p, second, 'Three identical signs would not tell me which turn to take.')
    await expect(selected(p)).toContainText(second)
    await expect(button(p, 'Review 1')).toBeEnabled()
    await p.keyboard.press('r')
    await expect(p.getByRole('region', { name: 'Review' })).toContainText(front)
    await p.keyboard.press('Space')
    await expect(p.getByRole('region', { name: 'Review' })).toContainText(back)
    await p.keyboard.press('4')
    await expect(p.getByRole('heading', { name: 'Session complete' })).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(button(p, 'Review 0')).toBeDisabled()
  })

  await test.step('Compare the pair from memory and add the explanation to the map', async () => {
    await p.keyboard.press('f')
    const answer = field(p, 'Your explanation')
    await expect(answer).toBeVisible()
    await expect(p.getByText(quote, { exact: true })).toBeHidden()
    await answer.fill('A repeated initial would point me to more than one section.')
    await answer.press('Control+Enter')
    await expect(p.getByText(quote, { exact: true })).toBeVisible()
    await expect(button(p, second)).toBeVisible()
    await p.getByLabel(/Claim title/).fill(connection)
    await p.keyboard.press('Control+Enter')
    await expect(p.getByRole('heading', { name: 'Main note linked to both ideas' })).toBeVisible()
    await button(p, 'Back to map').click()
    await expect(selected(p)).toContainText(connection)
  })

  await test.step('Use a cited step as evidence, publish once and follow the original source', async () => {
    await p.keyboard.press('w')
    const outline = p.getByRole('region', { name: 'Map outline' })
    await expect(outline.getByRole('listitem')).toHaveCount(3)
    await outline.getByRole('button').filter({ hasText: claim }).click()
    await button(p, 'Use as evidence').click()
    await button(p, 'Supports').click()
    await expect(button(p, 'Edit evidence · Supports')).toBeVisible()
    await field(p, 'Your synthesis').fill(draft)
    await field(p, 'Your synthesis').press('Control+Enter')
    await field(p, 'Main note title').fill(synthesis)
    await p.getByLabel('Also create a flashcard').uncheck()
    await button(p, 'Save main note').click()
    await followCitation(p)
  })

  await button(p, 'Settings').click()
  const { file, data } = await downloadBackup(p)
  expect(data.books).toHaveLength(1)
  expect(data.notes).toHaveLength(5)
  expect(data.highlights).toMatchObject([{ bookId: data.books[0].id, quote, page: 1 }])
  const note = (title: string) => data.notes.find((n) => n.title === title)!
  const reference = data.notes.find((n) => n.role === 'reference' && n.body === gloss)!
  expect(reference.tags).toEqual(['navigation', 'letter forms'])
  const source = reference.source
  expect(source).toMatchObject({
    quote,
    highlightId: data.highlights[0].id,
    entryId: reference.id,
  })
  expect(note(claim)).toMatchObject({ source, links: [] })
  expect([...note(connection).links].sort()).toEqual([note(claim).id, note(second).id].sort())
  expect(data.cards).toMatchObject([{ front, back, source }])
  expect(data.cards[0].noteId).toBeUndefined()
  expect(data.logs).toMatchObject([{ cardId: data.cards[0].id, grade: 4 }])
  expect(data.boards).toMatchObject([
    {
      title: map,
      draft,
      resultId: note(synthesis).id,
      items: [{ noteId: note(claim).id, lane: 'support' }],
    },
  ])

  await test.step('Restore in a fresh profile, reload, and read the same source from Studio', async () => {
    const context = await browser.newContext({ baseURL })
    try {
      const restored = await context.newPage()
      const errors: Error[] = []
      restored.on('pageerror', (error) => errors.push(error))
      await goToDesk(restored)
      await button(restored, 'Settings').click()
      await restored.getByLabel('Backup file').setInputFiles(file)
      await expect(restored.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
      await button(restored, 'Restore backup').click()
      await expect(restored.getByText('Backup loaded', { exact: true })).toBeVisible()
      await restored.reload()
      await button(restored, 'Settings').click()
      const copy = await downloadBackup(restored)
      expect(copy.data).toEqual(data)
      expect(Buffer.from(await copy.files[data.books[0].id].arrayBuffer())).toEqual(pdf.buffer)
      await restored.keyboard.press('Escape')
      await restored.keyboard.press('Control+k')
      const search = field(restored, 'Search workspace')
      await search.fill('map: ' + map)
      await search.press('Enter')
      await expect(button(restored, 'Review 0')).toBeDisabled()
      await expect(button(restored, 'Practice 1')).toBeEnabled()
      await restored.keyboard.press('w')
      await expect(field(restored, 'Your synthesis')).toHaveValue(draft)
      await button(restored, 'Open saved synthesis').click()
      await followCitation(restored)
      expect(errors).toEqual([])
    } finally {
      await context.close()
    }
  })
})
