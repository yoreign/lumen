import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { rejectWrite } from './blocked'
import { downloadBackup } from './download'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const answer = (p: Page) => field(p, 'Your explanation')
const pick = (p: Page, name: string) => p.getByRole('combobox', { name, exact: true })
const explain = 'Hiding the page tests whether familiarity is doing the work of retrieval.'
const connection = 'What does closing the page reveal?'
const response = 'The same passage is easy to recognize but harder to reproduce.'
const title = 'The page can supply a missing cue'
const name = 'When should I close the book?'
async function open(p: Page, start = true) {
  if (start) await p.goto('/#maps')
  else {
    await p.keyboard.press('g')
    await p.keyboard.press('a')
  }
  await btn(p, 'Add sample structure note').click()
  await expect(btn(p, 'Think')).toBeEnabled()
  await p.keyboard.press('f')
  await expect(pick(p, 'First idea')).toHaveValue('idea-3')
  await expect(pick(p, 'Second idea')).toHaveValue(start ? 'idea-0' : 'idea-2')
  await expect(answer(p)).toBeVisible()
}
async function read(p: Page) {
  await btn(p, 'Settings').click()
  return (await downloadBackup(p)).data
}

test('a map exercise keeps an unfinished individual session and saves a claim and its optional cue together', async ({
  page: p,
}) => {
  await p.goto('/#flow/idea-0')
  await p.getByRole('button', { name: /Start session/ }).click()
  await p.getByRole('button', { name: /Hide note/ }).click()
  const separate = 'Practice deliberately reproducing a whole idea.'
  await answer(p).fill(separate)
  await answer(p).blur()
  await open(p, false)
  // The pending individual answer is skipped automatically. A deliberate
  // choice can still compare those two ideas without losing the other draft.
  await pick(p, 'Second idea').selectOption('idea-0')
  await expect(p.locator('.compared-note')).toHaveCount(0)
  await p.keyboard.press('Space')
  await expect(answer(p)).toBeFocused()
  await answer(p).fill(explain)
  await answer(p).press('Control+Enter')
  await expect(p.getByRole('heading', { name: 'Check your explanation' })).toBeFocused()
  await expect(p.locator('.compared-note')).toHaveCount(2)
  await expect(p.locator('.existing-tie')).toContainText('can expose')
  await p.getByLabel(/Claim title/).fill(title)
  await p.getByLabel('Also make a flashcard').check()
  await field(p, 'Flashcard question').fill(connection)
  await rejectWrite(p, 'notes')
  await p.keyboard.press('Control+Enter')
  await btn(p, 'Retry').click()
  await expect(p.getByRole('heading', { name: 'Main note linked to both ideas' })).toBeVisible()
  await btn(p, 'Back to map').click()
  const step = p.getByRole('complementary', { name: 'Selected step' })
  await expect(step).toContainText(title)
  await expect(btn(p, 'Review 7')).toBeEnabled()
  await btn(p, 'Write').click()
  await expect(p.getByRole('region', { name: 'Map outline' }).locator('[aria-current]')).toContainText(
    title,
  )
  const data = await read(p)
  const child = data.notes.find((n) => n.title === title)!
  expect(child.links).toEqual(['idea-3', 'idea-0'])
  expect(child.question).toBe(connection)
  expect(child.source).toBeUndefined()
  expect(data.cards.filter((c) => c.front === connection)).toMatchObject([
    { noteId: child.id, back: explain, deck: name },
  ])
  expect(data.logs).toEqual([])
  expect(data.flow?.draft).toBe(separate)
  expect(data.boards?.find((b) => b.title === name)?.items).toHaveLength(0)
})

test('two unfinished explanations stay separate after reloading and resuming a custom pair', async ({
  page: p,
}) => {
  await open(p)
  await pick(p, 'Second idea').selectOption('idea-5')
  await btn(p, 'Find a limit').click()
  await answer(p).fill(explain)
  await answer(p).press('Escape')
  await p.keyboard.press('j')
  await expect(answer(p)).toHaveValue('')
  await answer(p).fill(response)
  await btn(p, 'Compare notes').click()
  await btn(p, 'Flashcard only').click()
  await field(p, 'Flashcard question').fill(connection)
  await p.reload()
  await expect(btn(p, 'New')).toHaveAccessibleDescription(/2 unfinished/)
  await btn(p, 'New').click()
  const resume = p.getByRole('button', { name: /Resume connection/ })
  await expect(resume).toHaveCount(2)
  await resume.last().click()
  await expect(pick(p, 'Second idea')).toHaveValue('idea-5')
  await expect(btn(p, 'Find a limit')).toHaveAttribute('aria-pressed', 'true')
  await expect(answer(p)).toHaveValue(explain)
  await btn(p, 'Clear').click()
  await btn(p, 'Discard response').click()
  await expect(answer(p)).toHaveValue('')
  await btn(p, 'New').click()
  await resume.click()
  await expect(answer(p)).toHaveValue(response)
  await btn(p, 'Compare notes').click()
  await expect(btn(p, 'Flashcard only')).toHaveAttribute('aria-pressed', 'true')
  await expect(field(p, 'Flashcard question')).toHaveValue(connection)
  await btn(p, 'Create flashcard').click()
  await expect(p.getByRole('heading', { name: 'Card created' })).toBeVisible()
  const data = await read(p)
  expect(data.notes).toHaveLength(15)
  expect(data.cards.at(-1)).toMatchObject({ front: connection, back: response, noteId: 'idea-0' })
  expect(data.logs).toEqual([])
})

test('an explicit connection changes one link and no evidence with no silent overwrite', async ({
  page: p,
}) => {
  await open(p)
  await btn(p, 'Swap ideas').click()
  await answer(p).fill(explain)
  await btn(p, 'Compare notes').click()
  await btn(p, 'Link').click()
  await field(p, 'Relationship').fill('tests for')
  await btn(p, 'Update link').click()
  await btn(p, 'Cancel').click()
  await expect(answer(p)).toHaveValue(explain)
  await btn(p, 'Update link').click()
  await p.getByRole('dialog').getByRole('button', { name: 'Update link' }).click()
  await expect(p.getByRole('heading', { name: 'Link recorded' })).toBeVisible()
  const data = await read(p)
  const a = data.notes.find((n) => n.id === 'idea-0')!
  expect(a.descriptions).toContainEqual({ to: 'idea-3', label: 'tests for', reason: explain })
  expect(data.noteHistory?.filter((v) => v.note.id === a.id)).toHaveLength(1)
  expect(data.cards).toHaveLength(12)
  expect(data.boards?.find((b) => b.title === name)?.items).toEqual([])
})

test.describe('mobile thinking', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 600 } })
  test('exactly one new direction and one saved card on a phone', async ({ page: p }) => {
    await open(p)
    await pick(p, 'Second idea').selectOption('idea-5')
    await btn(p, 'Apply').tap()
    await answer(p).fill(response)
    await btn(p, 'Compare notes').tap()
    await btn(p, 'Link').tap()
    await field(p, 'Relationship').fill('has an example in')
    await p.getByLabel('Also make a flashcard').check()
    await field(p, 'Flashcard question').fill(connection)
    expect(await p.locator('main').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
    await btn(p, 'Save link').tap()
    await expect(p.getByRole('heading', { name: 'Link recorded' })).toBeVisible()
    await btn(p, 'Toggle sidebar').tap()
    const data = await read(p)
    expect(data.notes.find((n) => n.id === 'idea-3')?.links).toContain('idea-5')
    expect(data.notes.find((n) => n.id === 'idea-5')?.links).not.toContain('idea-3')
    expect(data.cards.at(-1)).toMatchObject({ noteId: 'idea-3', front: connection, back: response })
  })
})
