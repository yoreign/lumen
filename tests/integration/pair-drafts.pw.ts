import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { rejectWrite, withBlockedWrite } from './blocked'
import { downloadBackup } from './download'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page) => p.getByRole('textbox', { name: 'Your explanation' })
const attempts = (p: Page) => p.getByRole('dialog').getByRole('button', { name: /Resume connection/ })
const first = 'The page can supply a missing cue.'
const second = 'Reconstructing the idea takes effort.'

async function failFirst(p: Page) {
  await p.goto('/#maps')
  await button(p, 'Add sample structure note').click()
  await button(p, 'Think').click()
  await field(p).fill(first)
  await button(p, 'Compare notes').click()
  await rejectWrite(p, 'notes')
  await button(p, 'Save main note').click()
  await expect(button(p, 'Retry')).toBeVisible()
}

async function interrupted(p: Page) {
  await failFirst(p)
  await button(p, 'Try again').click()
  await field(p).fill(second)
}

test('New opens the chosen answer after reloading two interrupted attempts on the same pair', async ({
  page: p,
}) => {
  await interrupted(p)
  await p.reload()
  const menu = button(p, 'New')
  const rows = attempts(p)
  await expect(menu).toHaveAccessibleDescription(/2 unfinished drafts/)
  await menu.click()
  await expect(rows).toHaveCount(2)
  await rows.filter({ hasText: first }).click()
  await expect(field(p)).toHaveValue(first)
  await button(p, 'Compare notes').click()
  // Opening a source and coming back must keep this attempt and comparison.
  await p.locator('.compared-note').first().getByRole('button').first().click()
  await expect(p).toHaveURL(/#notes\/idea-3$/)
  await p.goBack()
  await expect(field(p)).toHaveValue(first)
  await expect(button(p, 'Save main note')).toBeVisible()

  await menu.click()
  await rows.filter({ hasText: second }).click()
  await expect(field(p)).toHaveValue(second)
  await expect(button(p, 'Compare notes')).toBeVisible()
  await button(p, 'Clear').click()
  await button(p, 'Discard response').click()
  await expect(field(p)).toHaveValue('')
  await expect(menu).toHaveAccessibleDescription(/1 unfinished draft/)
  await menu.click()
  await expect(rows).toHaveCount(1)
  await rows.click()
  await expect(field(p)).toHaveValue(first)
})

test('retry saves the earlier claim once and keeps the later attempt independent after reload', async ({
  page: p,
}) => {
  await interrupted(p)
  await button(p, 'Retry').click()
  await expect(p.getByText('Main note saved', { exact: true })).toBeVisible()
  await expect(field(p)).toHaveValue(second)
  await p.reload()
  const menu = button(p, 'New')
  await expect(menu).toHaveAccessibleDescription(/1 unfinished draft/)
  await menu.click()
  await expect(attempts(p)).toHaveCount(1)
  await attempts(p).click()
  await expect(field(p)).toHaveValue(second)
  await field(p).press('Control+Enter')
  await button(p, 'Save main note').click()
  await expect(p.getByRole('heading', { name: 'Main note linked to both ideas' })).toBeVisible()
  await expect(menu).not.toHaveAccessibleDescription(/unfinished/)
  await button(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  for (const body of [first, second]) {
    const notes = data.notes.filter((n) => n.body === body)
    expect(notes).toHaveLength(1)
    expect(notes[0].links).toEqual(['idea-3', 'idea-0'])
    const train = data.boards?.find((b) => b.id === 'sample-train')
    expect(train?.structure?.steps.filter((s) => s.noteId === notes[0].id)).toHaveLength(1)
  }
})

test('reload reconciles a committed retry when the following claim fails before the queue drains', async ({
  page: p,
}) => {
  await failFirst(p)
  await rejectWrite(p, 'notes', 2)
  await withBlockedWrite(p, async () => {
    await button(p, 'Retry').click()
    await button(p, 'Try again').click()
    await field(p).fill(second)
    await button(p, 'Compare notes').click()
    await button(p, 'Save main note').click()
  })
  await expect(button(p, 'Retry')).toBeVisible()
  await p.reload()
  const menu = button(p, 'New')
  await expect(menu).toHaveAccessibleDescription(/1 unfinished draft/)
  await menu.click()
  await expect(attempts(p)).toHaveCount(1)
  await attempts(p).click()
  await expect(field(p)).toHaveValue(second)
  await button(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(data.notes.filter((n) => n.body === first)).toHaveLength(1)
  expect(data.notes.filter((n) => n.body === second)).toHaveLength(0)
})

test('excerpts from two interrupted answers are absent from New and search during blind recall', async ({
  page: p,
}) => {
  await interrupted(p)
  await p.reload()
  await button(p, 'Write').click()
  await button(p, 'Hide sources').click()
  await button(p, 'New').click()
  const modal = p.getByRole('dialog')
  await expect(modal.getByRole('button', { name: /Resume in Studio/ })).toHaveCount(1)
  await expect(modal).toContainText('2 drafts')
  await expect(modal).not.toContainText(first)
  await expect(modal).not.toContainText(second)
  await p.keyboard.press('Escape')
  await p.keyboard.press('Control+k')
  const search = p.getByRole('textbox', { name: 'Search workspace' })
  for (const answer of [first, second]) {
    await search.fill('> ' + answer)
    await expect(modal).toContainText('No matches found.')
  }
  await search.fill('> Resume in Studio')
  await search.press('Enter')
  await button(p, 'Show sources').click()
  await button(p, 'New').click()
  await expect(attempts(p)).toHaveCount(2)
})
