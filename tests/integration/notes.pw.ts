import type { Page } from '@playwright/test'
import { createNote, expect, test } from './harness'
import { rejectWrite, withBlockedWrite } from './blocked'
import { downloadBackup } from './download'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const deleted = (page: Page) => page.getByText('Main note deleted', { exact: true })
async function deleteNote(page: Page) {
  await button(page, 'Delete main note').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete main note' }).click()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/#notes')
  await expect(page.getByRole('heading', { name: 'All notes', exact: true })).toBeVisible()
})

test('accepting an inline link respects the next field and keeps the suffix intact', async ({
  page,
}) => {
  await page.keyboard.press('n')
  const title = page.getByRole('textbox', { name: 'Note title' })
  const note = page.getByRole('textbox', { name: 'Note', exact: true })
  const suggestion = page.locator('.wikichoices').getByText('Retrieval practice', { exact: true })
  await note.fill('See [[Retrieval practice]] for a comparison.')
  await note.evaluate((field: HTMLTextAreaElement) => {
    const at = field.value.indexOf(']]') + 1
    field.setSelectionRange(at, at)
  })
  await note.press('ArrowLeft')
  await expect(suggestion).toBeVisible()
  await suggestion.click()
  await expect(note).toBeFocused()
  await page.keyboard.insertText(' first')
  await expect(note).toHaveValue('See [[Retrieval practice]] first for a comparison.')

  await note.fill('See [[Retrieval pra')
  await expect(suggestion).toBeVisible()
  // Change fields in the same frame that the autocomplete menu closes.
  await title.evaluate((field) => {
    const done = new MutationObserver(() => {
      if (document.querySelector('.wikichoices')) return
      done.disconnect()
      field.focus()
    })
    done.observe(field.closest('form')!, { childList: true, subtree: true })
  })
  await page.keyboard.press('Enter')
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  await page.keyboard.insertText('Learning by recall')
  await expect(title).toHaveValue('Learning by recall')
  await expect(note).toHaveValue('See [[Retrieval practice]]')
})

test('autocomplete, backlinks and renaming keep linked notes reachable after a reload', async ({
  page,
}) => {
  await createNote(page, 'Fog (coastal) & tide', 'Cloud over cooler water.')
  await page.keyboard.press('n')
  const title = page.getByRole('textbox', { name: 'Note title' })
  await expect(title).toHaveValue('')
  const note = page.getByRole('textbox', { name: 'Note', exact: true })
  await title.fill('Temperature inversion')
  await note.pressSequentially('g n a r / ? 1 2 3 4 — See [[fog')
  await note.press('Enter')
  await expect(note).toHaveValue('g n a r / ? 1 2 3 4 — See [[Fog (coastal) & tide]]')
  await page.getByRole('button', { name: 'Preview', exact: true }).click()
  await expect(
    page.getByRole('dialog').getByText('Fog (coastal) & tide', { exact: true }).first(),
  ).toBeVisible()
  await page.getByRole('button', { name: /^Save main note/ }).click()
  const article = page.getByRole('article')
  await expect(article.getByRole('heading', { name: /Linked notes .*1/ })).toBeVisible()
  await article.getByRole('button', { name: 'Fog (coastal) & tide', exact: true }).first().click()
  await expect(article.getByRole('heading', { name: /Backlinks .*1/ })).toBeVisible()
  await article.getByRole('button', { name: 'Edit', exact: true }).click()
  await title.fill('Marine layer')
  await title.press('Control+Enter')
  await article.getByRole('button', { name: 'Temperature inversion', exact: true }).click()
  await expect(article.getByRole('heading', { name: 'Temperature inversion' })).toBeVisible()
  await page.reload()
  await expect(article).toContainText('See Marine layer')
  await expect(article.getByText('Fog (coastal) & tide')).toHaveCount(0)
})

test('duplicate validation preserves the draft and explicit links can be removed', async ({ page }) => {
  await createNote(page, 'Reservoir', 'A stored quantity.')
  await page.getByRole('button', { name: 'New linked main note' }).click()
  const title = page.getByRole('textbox', { name: 'Note title' })
  await title.fill('  reservoir ')
  const body = page.getByRole('textbox', { name: 'Note', exact: true })
  await body.fill('The rate of change of a quantity.')
  await body.press('Control+Enter')
  await expect(page.getByRole('alert')).toContainText(/title/i)
  await expect(body).toHaveValue('The rate of change of a quantity.')
  await title.fill('Flow rate')
  await title.press('Control+Enter')
  await page.getByRole('button', { name: 'Unlink Reservoir' }).click()
  await expect(page.getByRole('heading', { name: /Linked notes .*0/ })).toBeVisible()
  await deleteNote(page)
  await expect(deleted(page)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Flow rate' })).toHaveCount(0)
  await page.reload()
  const list = page.locator('.notes-list')
  await expect(list.getByRole('button', { name: /^Reservoir/ })).toBeVisible()
  await expect(list.getByRole('button', { name: /^Flow rate/ })).toHaveCount(0)
})

test('forcing a reload during a blocked deletion keeps the last committed note and links', async ({
  page,
  context,
}) => {
  const heading = page.getByRole('heading', { name: 'Retrieval practice', exact: true })
  await expect(heading).toBeVisible()
  // A reader in another tab holds the write across the reload.
  const blocker = await context.newPage()
  try {
    await blocker.goto('/sun.svg')
    await page.bringToFront()
    await withBlockedWrite(blocker, async () => {
      await deleteNote(page)
      await expect(
        page.getByRole('dialog').getByRole('status').filter({ hasText: 'Keep this tab open' }),
      ).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeVisible()
      await expect(deleted(page)).toHaveCount(0)
      page.once('dialog', (prompt) => prompt.accept())
      await page.reload({ waitUntil: 'commit' })
    })
  } finally {
    await blocker.close()
  }
  await expect(heading).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes.find((n) => n.id === 'idea-0')?.links).toContain('idea-1')
  expect(data.cards.find((c) => c.id === 'sample-0')?.noteId).toBe('idea-0')
  expect(data.noteHistory).toBeUndefined()
})

test('a failed deletion keeps the original and records exactly one deletion after retry', async ({
  page,
}) => {
  await rejectWrite(page, 'notes')
  await deleteNote(page)
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Your original work is intact')
  await expect(deleted(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await button(page, 'Settings').click()
  const copy = await downloadBackup(page)
  expect(copy.data.notes.some((n) => n.id === 'idea-0')).toBe(true)
  expect(copy.data.noteHistory).toBeUndefined()
  await page.keyboard.press('Escape')
  await deleteNote(page)
  await expect(deleted(page)).toBeVisible()
  await page.reload()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes.some((n) => n.id === 'idea-0')).toBe(false)
  expect(data.noteHistory).toMatchObject([{ kind: 'delete', note: { id: 'idea-0' } }])
})

test('a stale delete cannot claim success or overwrite an edit committed in another tab', async ({
  page,
  context,
}) => {
  await button(page, 'Delete main note').click()
  const other = await context.newPage()
  const revision = 'An edit made while deletion was being confirmed.'
  try {
    await other.goto('/#notes/idea-0')
    await button(other, 'Edit').click()
    const body = other.getByRole('textbox', { name: 'Note', exact: true })
    await body.fill(revision)
    await body.press('Control+Enter')
    await expect(other.getByText('Main note saved', { exact: true })).toBeVisible()
  } finally {
    await other.close()
  }
  await page.bringToFront()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete main note' }).click()
  await expect(page.getByRole('alert')).toContainText('Nothing was removed')
  await expect(deleted(page)).toHaveCount(0)
  page.once('dialog', (prompt) => prompt.accept())
  await page.reload()
  await expect(page.getByRole('article')).toContainText(revision)
})

test('a note becomes a linked flashcard, and practice leaves scheduling unchanged', async ({ page }) => {
  await createNote(page, 'Heat capacity', 'Energy needed to raise temperature by one degree.')
  await page.keyboard.press('c')
  await expect(page.getByLabel('Back', { exact: true })).toHaveValue(
    'Energy needed to raise temperature by one degree.',
  )
  await expect(page.getByLabel('Linked note').locator('option:checked')).toHaveText('Heat capacity')
  const question = 'How is heat capacity defined?'
  await page.getByLabel('Front', { exact: true }).fill(question)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('article').getByText(question)).toBeVisible()
  await page.getByRole('article').getByRole('button', { name: 'Practice' }).click()
  await expect(page.getByRole('heading', { name: question })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Heat capacity' })).toBeVisible()
  await page.keyboard.press('4')
  await expect(page.getByRole('heading', { name: 'Practice complete' })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: 'Heat capacity' })).toBeVisible()
  await page.goto('/#cards')
  await page.getByRole('textbox', { name: 'Search flashcards' }).fill(question)
  const entry = page.getByRole('button', { name: /How is heat capacity defined/ })
  await expect(entry).toContainText('New')
  await entry.click()
  await expect(page.getByText(/0 reviews/)).toBeVisible()
  await page.getByRole('main').getByRole('button', { name: 'Heat capacity', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Heat capacity' })).toBeVisible()
})

test('local search and topic selection survive opening a result and J/K navigation', async ({
  page,
}) => {
  await page
    .getByRole('complementary', { name: 'Sidebar' })
    .getByRole('button', { name: /^memory/ })
    .click()
  const topic = page.getByRole('heading', { name: 'memory', exact: true })
  await expect(topic).toBeVisible()
  await page.keyboard.press('/')
  const input = page.getByRole('textbox', { name: 'Search notes' })
  await expect(input).toBeFocused()
  await input.fill('retrieval')
  await page
    .getByRole('button', { name: /^Retrieval practice/ })
    .first()
    .click()
  await expect(input).toHaveValue('retrieval')
  await expect(topic).toBeVisible()
  const article = page.getByRole('article')
  await expect(article.getByRole('heading', { name: 'Retrieval practice' })).toBeVisible()
  await page.keyboard.press('j')
  await expect(article.getByRole('heading', { name: 'Retrieval cues' })).toBeVisible()
  await expect(input).toHaveValue('retrieval')
  await page.keyboard.press('k')
  await expect(article.getByRole('heading', { name: 'Retrieval practice' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear tag' }).click()
  await expect(input).toHaveValue('')
  await expect(topic).toHaveCount(0)
})

test('choosing and removing links or a question leaves keyboard focus in the editor', async ({
  page,
}) => {
  await page.keyboard.press('n')
  const form = page.getByRole('dialog')
  const link = form.getByRole('button', { name: 'Link a note', exact: true })
  const search = form.getByLabel('Search links')
  await form.getByLabel('Note title').fill('An explicit link')
  await link.click()
  await search.fill('Feedback loops')
  await search.press('Escape')
  await expect(link).toBeFocused()
  await link.press('Enter')
  await search.fill('Retrieval practice')
  await search.press('Enter')
  await expect(link).toBeFocused()
  await form.getByRole('button', { name: 'Unlink Retrieval practice' }).click()
  await expect(link).toBeFocused()
  await form.getByRole('button', { name: 'Add question' }).click()
  await form.getByLabel('Recall question', { exact: true }).fill('Change this?')
  await form.getByRole('button', { name: 'Remove recall question' }).click()
  await expect(form.getByLabel('Note', { exact: true })).toBeFocused()
  await link.click()
  await search.fill('Feedback loops')
  await search.press('Enter')
  await page.keyboard.press('Control+Enter')
  await expect(form).toHaveCount(0)
  await expect(
    page.getByRole('article').getByRole('button', { name: 'Feedback loops', exact: true }),
  ).toBeVisible()
})

test('all capture actions keep the open topic through browsing and an empty search', async ({
  page,
}) => {
  const topic = page.getByRole('heading', { name: 'memory', exact: true })
  await page
    .getByRole('complementary', { name: 'Sidebar' })
    .getByRole('button', { name: /^memory/ })
    .click()
  await expect(topic).toBeVisible()
  const form = page.getByRole('dialog')
  const tags = form.getByRole('textbox', { name: 'Tags', exact: true })
  const dismiss = async (value = '#memory') => {
    await expect(tags).toHaveValue(value)
    await tags.press('Escape')
    await expect(form).toHaveCount(0)
  }
  const add = page.getByRole('main').getByRole('button', { name: 'New main note', exact: true })
  await add.click()
  await dismiss()
  await page.keyboard.press('j')
  await expect(page).not.toHaveURL(/tag/)
  await page.keyboard.press('n')
  await dismiss()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await form.getByText('New main note', { exact: true }).click()
  await dismiss()
  await page.getByRole('textbox', { name: 'Search notes' }).fill('zzzz no matches')
  await expect(add).toHaveCount(2)
  await add.last().click()
  await expect(tags).toHaveValue('#memory')
  await form.getByRole('textbox', { name: 'Note title' }).fill('A new topic example')
  await form.getByRole('textbox', { name: 'Note', exact: true }).fill('A test of recall cues.')
  await tags.press('Control+Enter')
  await expect(page.getByRole('heading', { name: 'A new topic example' })).toBeVisible()
  await expect(topic).toBeVisible()
  await page.keyboard.press('c')
  await expect(form.getByLabel('Deck', { exact: true })).toHaveValue('Memory')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Clear tag' }).click()
  await expect(topic).toHaveCount(0)
  await page.keyboard.press('n')
  await dismiss('')
})
