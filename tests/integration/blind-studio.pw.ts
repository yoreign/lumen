import type { Page } from '@playwright/test'
import { downloadBackup } from './download'
import { expect, test } from './harness'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const dialog = (p: Page) => p.getByRole('dialog')
const board = (p: Page) => dialog(p).getByRole('combobox', { name: 'Board', exact: true })
const writer = (p: Page) => p.getByRole('textbox', { name: 'Your synthesis' })
const attempt = 'My unaided explanation belongs to the current attempt.'
const draft = 'This earlier draft should stay out of sight.'

async function conceal(p: Page) {
  await writer(p).fill(draft)
  await button(p, 'Hide sources').click()
  await writer(p).fill(attempt)
  await expect(p.getByRole('region', { name: 'Synthesis' })).toContainText('Saved locally')
  await writer(p).press('Escape')
}

async function privateChoice(p: Page, id: string) {
  await expect(board(p)).toHaveValue(id)
  await expect(dialog(p)).not.toContainText('already on the board')
  await expect(dialog(p)).not.toContainText(draft)
  await expect(dialog(p)).not.toContainText(attempt)
  await expect(button(p, 'Add to board')).toHaveCount(0)
  await expect(button(p, 'Resume in Studio')).toBeVisible()
}

test('pinning does not reveal membership or change a hidden board, even with the submit shortcut', async ({
  page: p,
}) => {
  await p.goto('/#studio/sample-board')
  await conceal(p)
  // Retrieval practice is pinned. Retrieval cues is not.
  for (const title of ['Retrieval practice', 'Retrieval cues']) {
    await p.keyboard.press('Control+k')
    const search = p.getByRole('textbox', { name: 'Search workspace' })
    await search.fill('note: ' + title)
    await search.press('Shift+Enter')
    await button(p, 'Pin to Studio').click()
    await expect(p.getByRole('region', { name: 'Selected material' })).toContainText(title)
    await privateChoice(p, 'sample-board')
    await board(p).press('Control+Enter')
    await expect(dialog(p)).toBeHidden()
    await expect(writer(p)).toHaveValue(attempt)
    await expect(button(p, 'Show sources')).toBeVisible()
  }
  await expect(p.locator('.studio-cover')).not.toContainText('6 items')
  await button(p, 'My boards').click()
  await expect(dialog(p)).toContainText('Sources hidden')
  await expect(dialog(p)).not.toContainText('6 items')
  await p.keyboard.press('Escape')
  await button(p, 'Show sources').click()
  await expect(writer(p)).toHaveValue(draft)
  await expect(p.locator('.studio-item')).toHaveCount(6)
  await p.getByText('Compare with first attempt').click()
  await expect(p.getByText(attempt, { exact: true })).toBeVisible()
})

test('a reader can choose a different board or start a new one while a mapped board stays hidden', async ({
  page: p,
}) => {
  await p.goto('/#maps')
  await button(p, 'Add sample structure note').click()
  await button(p, 'Write').click()
  await conceal(p)
  await p.goto('/#reader/guide-0')
  await expect(button(p, 'Select text')).toBeVisible()
  await p.keyboard.press('s')
  await expect(button(p, 'Add to Studio')).toBeVisible()
  await p.keyboard.press('p')
  await privateChoice(p, 'sample-train')
  await board(p).selectOption('sample-board')
  await button(p, 'Add to board').click()
  await expect(p.getByText('Added to Studio')).toBeVisible()

  await p.goto('/#notes/idea-2')
  await expect(p.getByRole('heading', { name: 'Retrieval cues' })).toBeVisible()
  await p.keyboard.press('p')
  await board(p).selectOption('')
  const title = 'How much help should a cue give?'
  const memo = 'Keep the hint small.'
  await dialog(p).getByLabel('Research question').fill(title)
  await dialog(p).getByLabel('Why it matters').fill(memo)
  await board(p).selectOption('sample-train')
  await privateChoice(p, 'sample-train')
  await button(p, 'Resume in Studio').click()
  await button(p, 'Keep editing').click()
  await board(p).selectOption('')
  await expect(dialog(p).getByLabel('Research question')).toHaveValue(title)
  await expect(dialog(p).getByLabel('Why it matters')).toHaveValue(memo)
  await button(p, 'Add to board').click()
  await expect(p.getByText('Added to Studio')).toBeVisible()
  await button(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(data.boards?.find((b) => b.id === 'sample-train')).toMatchObject({
    hidden: true,
    draft,
    recall: attempt,
    items: [],
  })
  expect(data.boards?.find((b) => b.id === 'sample-board')?.items.at(-1)?.source?.bookId).toBe('guide-0')
  expect(data.boards?.find((b) => b.title === title)?.items).toMatchObject([{ noteId: 'idea-2', memo }])
})

test('New groups paused drafts by hidden board until I explicitly show its sources', async ({
  page: p,
}) => {
  const field = (name: string) => p.getByRole('textbox', { name, exact: true })
  const train = 'When should I close the book?'
  const hub = 'My study routine'
  const continuation = 'Use a blank sheet as a cue'
  const response = 'Closing the book removes hints.'
  const append = 'Find a quiet corner'
  await p.goto('/#maps')
  await button(p, 'Add sample structure note').click()
  await button(p, 'Build on this idea').click()
  await field('Note title').fill(continuation)
  await field('Note title').press('Escape')
  await button(p, 'Think').click()
  await field('Your explanation').fill(response)
  await field('Your explanation').press('Escape')
  await p.goto('/#studio/sample-train')
  await conceal(p)

  await p.goto('/#maps')
  await button(p, 'Create Topic hub for memory').click()
  await field('Map title').fill(hub)
  await button(p, 'Create Topic hub').click()
  await button(p, 'Add main notes').click()
  await button(p, 'Write a new main note').click()
  await field('Note title').fill(append)
  await field('Note title').press('Escape')
  await button(p, 'Write').click()
  await conceal(p)
  await p.reload()

  const menu = button(p, 'New')
  const sealed = dialog(p).getByRole('button', { name: /Resume in Studio/ })
  await expect(menu).toHaveAccessibleDescription(/3 unfinished drafts/)
  await menu.click()
  await expect(dialog(p)).toContainText('3 unfinished drafts')
  await expect(sealed).toHaveCount(2)
  await expect(sealed.filter({ hasText: train })).toContainText(
    'Show sources, then open New for 2 drafts',
  )
  await expect(sealed.filter({ hasText: hub })).toContainText('Show sources, then open New for 1 draft')
  for (const secret of [append, continuation, response, 'Fluency and familiarity', attempt, draft]) {
    await expect(dialog(p)).not.toContainText(secret)
  }
  await p.keyboard.press('Escape')
  await p.keyboard.press('Control+k')
  const search = field('Search workspace')
  await search.fill('> ' + continuation)
  await expect(dialog(p)).toContainText('No matches found.')
  await search.fill('> Resume in Studio')
  await expect(sealed).toHaveCount(2)
  await sealed.filter({ hasText: train }).click()
  await expect(p).toHaveURL(/#studio\/sample-train$/)
  await expect(writer(p)).toHaveValue(attempt)
  await button(p, 'Show sources').click()
  await menu.click()
  await expect(sealed).toHaveCount(1)
  await expect(dialog(p)).not.toContainText(append)
  await dialog(p)
    .getByRole('button', { name: /Resume connection/ })
    .click()
  await expect(field('Your explanation')).toHaveValue(response)
  await menu.click()
  await dialog(p)
    .getByRole('button', { name: /Resume main note/ })
    .click()
  await expect(field('Note title')).toHaveValue(continuation)
  await field('Note title').press('Escape')
  await menu.click()
  await sealed.click()
  await expect(p.getByRole('heading', { name: hub })).toBeVisible()
  await button(p, 'Show sources').click()
  await menu.click()
  await expect(sealed).toHaveCount(0)
  await dialog(p)
    .getByRole('button', { name: /Resume main note/ })
    .filter({ hasText: append })
    .click()
  await expect(dialog(p)).toContainText('Adding to ' + hub)
  await expect(field('Note title')).toHaveValue(append)
})
