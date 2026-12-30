import { test, expect, goToDesk } from './harness'
import { downloadBackup } from './download'
import { pdfFixture } from '../reader/fixtures'

test('a fresh personal PDF becomes a corrected Flow reflection and a scheduled flashcard', async ({
  page,
}) => {
  test.setTimeout(120000)
  await goToDesk(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const modal = page.getByRole('dialog')
  await button('Settings').click()
  await button('Remove examples').click()
  await button('Remove examples').click()
  await expect(page.getByRole('heading', { name: 'Start with a passage' })).toBeVisible()
  await button('View library').click()
  await button('Import book').click()
  await page.getByLabel('Import book file').setInputFiles(pdfFixture())
  const reader = page.getByRole('region', { name: 'Reading area' })
  const quote = 'First page with selectable text.'
  await expect(reader.getByText(quote)).toBeVisible()
  await expect(button('Select text')).toBeVisible()
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('Shift+f')
  await expect(page.getByRole('heading', { name: /Recall reader/ })).toBeVisible()
  await expect(page.getByText(quote, { exact: true })).toBeVisible()
  await button('Apply it').click()
  await page.getByRole('button', { name: /Hide passage/ }).click()
  await expect(page.getByText(/Predict an outcome/)).toBeVisible()
  await expect(page.getByText(quote, { exact: true })).toHaveCount(0)
  const response = page.getByRole('textbox', { name: 'Your explanation' })
  await response.fill('I could select any page in a PDF.')
  await response.press('Control+Enter')
  await expect(page.getByText(quote, { exact: true })).toBeVisible()
  const corrected = 'A text layer makes a PDF searchable. An image-only page would need OCR.'
  await response.fill(corrected)
  await page.getByText('Your first attempt').click()
  await expect(page.getByText('I could select any page in a PDF.')).toBeVisible()
  await response.press('Control+Enter')
  const title = 'When a PDF becomes searchable'
  const name = page.getByRole('textbox', { name: 'Reflection title' })
  await name.fill(title)
  // An ordinary reopen checks persisted writing. A forced navigation while
  // the DB is blocked is tested separately in interrupted-writing.pw.ts.
  await button('Settings').click()
  await expect(button('Restore backup')).toBeEnabled()
  await page.reload()
  await expect(name).toHaveValue(title)
  await name.press('Control+Enter')
  await expect(button(title)).toBeVisible()
  await button('Create flashcard').click()
  await modal.getByRole('combobox', { name: 'Use for this flashcard' }).selectOption('note')
  await expect(modal.getByRole('textbox', { name: 'Back', exact: true })).toHaveValue(corrected)
  const question = 'How does a text layer change what I can do with a scanned page?'
  const front = modal.getByRole('textbox', { name: 'Front', exact: true })
  await front.fill(question)
  await front.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Study modes' })
    .getByRole('button', { name: 'Desk' })
    .click()
  await expect(page.getByRole('heading', { name: '1 flashcard to review' })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByRole('heading', { name: question })).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await button('Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.books).toHaveLength(1)
  expect(data.logs).toHaveLength(1)
  expect(data.notes).toHaveLength(2)
  const main = data.notes.find((n) => n.title === title)!
  const reference = data.notes.find((n) => n.role === 'reference')!
  expect(reference.source).toMatchObject({ page: 1, quote, entryId: reference.id })
  expect(main.source?.entryId).toBe(reference.id)
  expect(main).toMatchObject({ title, body: corrected, links: [], source: { page: 1, quote } })
  expect(data.cards[0]).toMatchObject({
    front: question,
    back: corrected,
    noteId: main.id,
  })
  expect(data.cards[0].source).toBeUndefined()
  await page.keyboard.press('Escape')
  await button('Main notes').click()
  await page.getByRole('button', { name: /Recall reader.*1/ }).click()
  await expect(reader.getByText(quote)).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(CSS.highlights.get('reader-target') ?? []).map((r) => r.toString()),
      ),
    )
    .toEqual([quote])
})

test('Flow can begin with a saved highlight, filter study material and retain a connection after switching targets', async ({
  page,
}) => {
  await page.goto('/#reader/guide-1')
  await expect(page.getByRole('button', { name: 'Select text' })).toBeVisible()
  await page.keyboard.press('s')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('h')
  await page.getByRole('button', { name: 'Flow', exact: true }).click()
  await page.getByRole('button', { name: 'Use a reference entry' }).click()
  const search = page.getByRole('textbox', { name: 'Search study material' })
  await search.fill('delayed')
  await search.press('Enter')
  await expect(page.getByText('Starting passage')).toBeVisible()
  await page.getByRole('button', { name: /Start session/ }).click()
  await page.getByRole('button', { name: 'Test its limits' }).click()
  await page.getByRole('button', { name: /Hide passage/ }).click()
  await expect(page.getByText(/Under what conditions/)).toBeVisible()
  const answer = page.getByRole('textbox', { name: 'Your explanation' })
  await answer.fill('A late feedback signal matters only if it can influence action.')
  await answer.press('Control+Enter')
  await page.getByRole('button', { name: /Connect ideas/ }).click()
  const picker = page.getByRole('combobox', { name: /Connect with/ })
  await picker.selectOption({ label: 'Feedback loops' })
  const rationale = page.getByRole('textbox', { name: 'Explain the connection' })
  await rationale.fill('Compare the delay in each loop.')
  await picker.selectOption({ label: 'No second note' })
  await picker.selectOption({ label: 'Feedback loops' })
  await expect(rationale).toHaveValue('Compare the delay in each loop.')
  await rationale.press('Control+Enter')
  await expect(page.getByRole('heading', { name: 'Your idea is connected.' })).toBeVisible()
})
