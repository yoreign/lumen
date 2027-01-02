import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { fromHighlight } from '../../src/passages'
import { seed } from '../../src/seed'
import { rejectWrite, withBlockedWrite } from './blocked'
import { downloadBackup } from './download'
import { expect, test } from './harness'

test.describe.configure({ timeout: 120_000 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const search = (page: Page) => page.getByRole('combobox', { name: 'Find a main note by title' })
const dialog = (page: Page) => page.getByRole('dialog')
const question = 'How does checking my prediction help?'

async function setup(page: Page) {
  const { data, files } = seed()
  const [note, other] = data.notes
  note.body += '\n\nCompare [[' + other.title + ']].'
  note.question = question
  delete note.source
  delete data.notes[6].source
  const mark = { ...data.notes[3].source!, id: 'a-concrete-example', color: 'mint', fraction: 0.35 }
  data.highlights = [mark]
  const file = await exportBackup(data, async (id) => files[id])
  await page.goto('/')
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'passage.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await button(page, 'Restore backup').click()
  await button(page, 'View library').click()
  await button(page, 'Highlights 1').click()
  await expect(button(page, 'No main note or flashcard 1')).toBeVisible()
  return { note, data, mark }
}

async function axe(page: Page) {
  const scan = await new AxeBuilder({ page })
    .include('.modal-cite')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(scan.violations.map((v) => [v.id, v.nodes[0].failureSummary])).toEqual([])
}

test('confirming a citation changes only the intended note and waits for disk before advancing', async ({
  page,
}) => {
  const { note, data, mark } = await setup(page)
  await page.keyboard.press('l')
  await expect(search(page)).toBeFocused()
  await expect(dialog(page)).toContainText(mark.quote)
  await expect(page.getByRole('option')).toHaveCount(6)
  await axe(page)
  const next = await page.getByRole('option').nth(1).locator('span').innerText()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toContainText(next)
  await button(page, 'Change main note').click()
  await expect(search(page)).toBeFocused()
  await search(page).fill('Not a title in this library')
  await expect(page.getByRole('option')).toHaveCount(0)
  await search(page).fill(note.title)
  await page.keyboard.press('Enter')
  await expect(button(page, 'Attach citation')).toBeFocused()
  await expect(dialog(page)).toContainText(question)
  await axe(page)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(button(page, 'No main note or flashcard 1')).toBeVisible()
  await button(page, 'Cite in existing main note').click()
  await page.getByRole('option', { name: note.title }).click()
  await withBlockedWrite(page, async () => {
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(button(page, 'No main note or flashcard 1')).toBeVisible()
    await expect(button(page, 'Open saved main note')).toHaveCount(0)
  })
  await expect(button(page, 'No main note or flashcard 0')).toBeVisible()
  await button(page, 'Open saved main note').click()
  await expect(page).toHaveURL(/#notes\/idea-0$/)
  await page.reload()
  await expect(page.getByRole('article')).toContainText(mark.quote)
  await button(page, 'Settings').click()
  const saved = (await downloadBackup(page)).data
  expect(saved.cards).toEqual(data.cards)
  const entry = saved.notes.find((n) => n.role === 'reference')!
  expect(entry.source).toEqual({ ...fromHighlight(mark), entryId: entry.id })
  expect(saved.highlights[0].entryId).toBe(entry.id)
  expect(saved.notes.find((n) => n.id === note.id)).toEqual({
    ...note,
    updated: expect.any(Number),
    source: entry.source,
    sources: [entry.source],
    address: expect.any(String),
  })
  expect(saved.notes).toHaveLength(data.notes.length + 1)
  expect(saved.noteHistory?.[0].note).toEqual(note)
  await page.keyboard.press('Escape')
  await button(page, 'Edit').click()
  await button(page, 'Remove source 1').click()
  await expect(dialog(page)).toContainText('reference entry stay intact')
  await button(page, 'Remove from draft').click()
  await button(page, 'Save main note').click()
  await expect(page.getByRole('article')).not.toContainText(mark.quote)
  await button(page, 'Note history').click()
  await expect(page.getByRole('region', { name: 'Version preview' })).toContainText(mark.quote)
  for (let i = 0; i < 2; i++) await button(page, 'Restore version').click()
  // Restoring the writing must respect the explicit unlink.
  await expect(page.getByRole('article')).not.toContainText(mark.quote)
})

test('unfinished edits are protected and a retried citation keeps the saved changes', async ({
  page,
}) => {
  const { note, mark } = await setup(page)
  await page.goto('/#notes/' + note.id)
  await button(page, 'Edit').click()
  const body = page.getByLabel('Note', { exact: true })
  await body.fill('My own interpretation')
  await body.press('Escape')
  await page.goto('/#library')
  await button(page, 'Highlights 1').click()
  await button(page, 'Cite in existing main note').click()
  await page.getByRole('option', { name: note.title }).click()
  await expect(button(page, 'Attach citation')).toHaveCount(0)
  await button(page, 'Resume main note').click()
  await expect(body).toHaveValue('My own interpretation')
  await button(page, 'Save main note').click()
  await expect(page.getByText('Main note saved', { exact: true })).toBeVisible()
  await button(page, 'Cite in existing main note').click()
  await page.getByRole('option', { name: note.title }).click()
  await expect(dialog(page)).toContainText('My own interpretation')
  await rejectWrite(page, 'notes')
  await button(page, 'Attach citation').click()
  await expect(button(page, 'Retry')).toBeVisible()
  await expect(button(page, 'No main note or flashcard 1')).toBeVisible()
  await button(page, 'Retry').click()
  await button(page, 'Open saved main note').click()
  await page.reload()
  await expect(page.getByRole('article')).toContainText(mark.quote)
  await expect(page.getByRole('article')).toContainText('My own interpretation')
})

test.describe('phone', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } })
  test('a phone can cite a live passage without a keyboard or an empty extra draft', async ({
    page,
  }) => {
    await page.goto('/#reader/guide-0')
    await button(page, 'Select text').tap()
    const actions = page.getByRole('group', { name: 'Passage actions' })
    await actions.getByRole('button', { name: 'Create main note', exact: true }).tap()
    await button(page, 'Cite in existing main note').tap()
    await expect(dialog(page)).toContainText('Fluency and familiarity')
    await expect(dialog(page)).toContainText('Choose a main note that doesn’t cite this passage')
    expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
    await button(page, 'Create main note').tap()
    await page.getByLabel('Note title').fill('A second thought')
    await expect(button(page, 'Cite in existing main note')).toHaveCount(0)
    await button(page, 'Save main note').tap()
    await button(page, 'Open saved main note').tap()
    await expect(page.getByRole('article')).toContainText('Fluency and familiarity')
    await expect(page.locator('#new-drafts')).toHaveCount(0)
  })
})

test('L works from a live selection and from the actions of a book search match', async ({ page }) => {
  await page.goto('/#reader/guide-0')
  await expect(button(page, 'Select text')).toBeEnabled()
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('Shift+l')
  await expect(search(page)).toBeFocused()
  await expect(dialog(page)).toContainText('Fluency and familiarity')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k')
  const find = page.getByRole('textbox', { name: 'Search workspace' })
  await find.fill('darker water')
  await find.press('Control+Enter')
  await expect(page.getByText('1 matching page', { exact: true })).toBeVisible()
  await find.press('Shift+Enter')
  await expect(dialog(page)).toContainText('Cite in existing main note')
  await page.keyboard.press('l')
  await expect(search(page)).toBeFocused()
  await expect(dialog(page)).toContainText('darker water')
})
