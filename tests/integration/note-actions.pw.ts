import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { newMap } from '../../src/maps/model'
import { blank } from '../../src/seed'
import type { Library, Note } from '../../src/types'
import { deleteNote, restoreVersion, saveNote } from '../../src/versions'
import { rejectWrite, withBlockedWrite } from './blocked'
import { downloadBackup } from './download'
import { createNote, expect, test } from './harness'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const dialog = (p: Page) => p.getByRole('dialog')
const target = (p: Page) => dialog(p).getByRole('combobox', { name: 'Link to' })

const idea = (id: string, title: string, body = ''): Note => ({
  id,
  title,
  body,
  tags: [],
  links: [],
  created: 10,
  updated: 10,
})
async function open(page: Page, data: Library, id: string) {
  await page.goto('/')
  await button(page, 'Settings').click()
  const backup = await exportBackup(data, async () => new Blob())
  await page.getByLabel('Backup file').setInputFiles({
    name: 'references.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await backup.arrayBuffer()),
  })
  await expect(dialog(page).getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.goto('/#notes/' + id)
  await expect(page.getByRole('article')).toBeVisible()
}

test('a hidden map-only step survives deletion and a reused title without disclosing evidence', async ({
  page,
}) => {
  const n = idea('old', 'Reading cues', 'Familiar cues can aid recognition.')
  const board = newMap('A private argument', 'train', [n.id])
  const reason = 'Explain the gap between the two experiences.'
  board.structure!.steps[0].reason = reason
  await open(page, { ...blank(), notes: [n], boards: [{ ...board, hidden: true }] }, n.id)
  await page.setViewportSize({ width: 320, height: 360 })
  await button(page, 'Delete main note').click()
  await expect(dialog(page).getByRole('heading', { name: 'Delete this main note?' })).toBeInViewport()
  await expect(dialog(page).getByText(n.title, { exact: true })).toBeInViewport({ ratio: 1 })
  await expect(dialog(page)).toContainText('1 map')
  await expect(dialog(page)).toContainText('“Missing note”')
  await expect(dialog(page)).not.toContainText(board.title)
  await expect(dialog(page)).not.toContainText(reason)
  expect(await dialog(page).evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1)
  await expect(button(page, 'Cancel')).toBeFocused()
  await expect(button(page, 'Cancel')).toBeInViewport({ ratio: 1 })
  await dialog(page).getByRole('button', { name: 'Delete main note' }).click()
  await expect(page.getByText('Main note deleted', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 800 })
  await createNote(page, n.title, 'A different idea.')
  await button(page, 'Studio').click()
  const outline = page.getByRole('region', { name: 'Map outline' })
  await expect(button(page, 'Show sources')).toBeVisible()
  await expect(outline).toHaveCount(0)
  await expect(page.getByText(reason, { exact: true })).toHaveCount(0)
  await button(page, 'Show sources').click()
  await expect(outline).toContainText('Note unavailable')
  await expect(outline).toContainText(reason)
  await button(page, 'Note history').click()
  await button(page, 'Save copy').click()
  await expect(dialog(page)).toContainText('A copy won’t reconnect missing map steps.')
  await button(page, 'Cancel').click()
  await button(page, 'Note history').click()
  await button(page, 'Restore note').click()
  await expect(dialog(page)).toContainText('Reading cues (restored)')
  await expect(dialog(page)).toContainText('Existing map steps reconnect to this note.')
  await button(page, 'Restore note').click()
  await expect(page.getByText('Note restored', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('article')).toContainText(n.body)
  await button(page, 'Studio').click()
  await expect(outline).toContainText('Reading cues (restored)')
  await expect(outline).toContainText(reason)
})

test('a narrow deletion review has a safe first action and can lead to a reversible link', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#notes/idea-0')
  await button(page, 'Delete main note').click()
  await expect(dialog(page)).toContainText('6 connected notes')
  await expect(dialog(page)).toContainText('1 Studio board')
  await expect(dialog(page)).toContainText('1 linked flashcard')
  await expect(button(page, 'Cancel')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByRole('article')).toBeVisible()
  await button(page, 'Delete main note').click()
  await button(page, 'Keep both and link to another note').click()
  await expect(target(page)).toBeFocused()
  await expect(target(page)).toHaveValue('')
  await expect(dialog(page).getByRole('button', { name: /Add link/ })).toBeDisabled()
  await target(page).selectOption('idea-1')
  await expect(dialog(page)).toContainText('already connected')
  await button(page, 'Describe link').click()
  await expect(page.getByLabel('Relationship', { exact: true })).toHaveValue('pairs with')
  await page.keyboard.press('Escape')
  await page.keyboard.press('l')
  await target(page).selectOption('idea-6')
  await expect(dialog(page)).toContainText('Living Systems')
  await expect(dialog(page)).toContainText('Delays in a system')
  await expect
    .poll(() => dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Unlink Delays in a system')).toHaveCount(0)
  await page.keyboard.press('l')
  await target(page).selectOption('idea-6')
  await withBlockedWrite(page, async () => {
    await target(page).press('Control+Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(page.getByText('Notes linked', { exact: true })).toHaveCount(0)
  })
  await expect(page.getByText('Notes linked', { exact: true })).toBeVisible()
  await page.reload()
  await button(page, 'Unlink Delays in a system').click()
  await expect(button(page, 'Unlink Delays in a system')).toHaveCount(0)
  await button(page, 'Toggle sidebar').click()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes).toHaveLength(15)
  expect(data.noteHistory?.map((v) => v.kind)).toEqual(['edit', 'edit'])
  expect(data.notes[0].links).toEqual(['idea-1', 'idea-3', 'idea-5', 'idea-10'])
  expect(data.cards).toHaveLength(12)
  expect(data.logs).toEqual([])
})

test('a new search clears a previous link choice and a held Enter does not replace it', async ({
  page,
}) => {
  const notes = Array.from({ length: 110 }, (_, i) => idea('note-' + i, 'Saved idea ' + i))
  notes.push(idea('kite', 'Kite wings'), idea('owl', 'Owl wings'))
  await open(page, { ...blank(), notes }, 'note-1')
  await page.keyboard.press('l')
  const field = dialog(page).getByLabel('Filter notes for Link to')
  await expect(field).toBeFocused()
  await field.fill('kite')
  await field.press('Enter')
  await expect(target(page)).toHaveValue('kite')
  await field.fill('missing bird')
  await field.press('Control+Enter')
  await expect(target(page)).toHaveValue('')
  await expect(dialog(page)).toContainText('No matching titles')
  await field.fill('owl')
  await field.press('Control+Enter')
  await expect(target(page)).toHaveValue('')
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(target(page)).toHaveValue('owl')
  await field.press('Control+Enter')
  await expect(button(page, 'Unlink Owl wings')).toBeVisible()
  await expect(button(page, 'Unlink Kite wings')).toHaveCount(0)
})

test('restoring identical text recovers the original target instead of its replacement', async ({
  page,
}) => {
  const original = idea('old', 'Step', 'The original step.')
  const glossary = idea('index', 'Index', 'See [[Step]].')
  const temporary = { ...glossary, body: 'Temporary.' }
  let d = saveNote({ ...blank(), notes: [glossary, original] }, glossary, temporary)
  d = deleteNote(saveNote(d, temporary, glossary), 'old')
  d = restoreVersion(
    saveNote(d, undefined, idea('new', 'Step', 'A new subject.')),
    d.noteHistory![0],
  ).data
  await open(page, d, glossary.id)
  await button(page, 'Note history').click()
  await page.getByLabel('Search note history').fill('[[Step]]')
  await expect(dialog(page)).toContainText('The text matches, but a link changed.')
  await button(page, 'Restore version').click()
  await expect(dialog(page)).toContainText('original links')
  await button(page, 'Restore version').click()
  await page.locator('.wiki-link').filter({ hasText: 'Step (restored)' }).click()
  await expect(page.getByRole('article')).toContainText('The original step.')
})

test('linking existing notes retains a held edit, the original citations and only confirms a committed connection', async ({
  page,
}) => {
  await page.goto('/#notes/idea-0')
  await button(page, 'Edit').click()
  const edit = page.getByRole('textbox', { name: 'Note', exact: true })
  await edit.fill('A fresh explanation of retrieval.')
  await edit.press('Escape')
  await button(page, 'Link existing').click()
  await target(page).selectOption('idea-6')
  await rejectWrite(page, 'notes')
  await target(page).press('Control+Enter')
  await expect(page.getByRole('alert')).toContainText('save')
  await expect(page.getByText('Notes linked', { exact: true })).toHaveCount(0)
  await button(page, 'Retry').click()
  await expect(page.getByText('Notes linked', { exact: true })).toBeVisible()
  await button(page, 'Edit').click()
  await expect(edit).toHaveValue('A fresh explanation of retrieval.')
  await edit.press('Control+Enter')
  await expect(page.getByText('Main note saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(button(page, 'Unlink Delays in a system')).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes[0]).toMatchObject({ body: 'A fresh explanation of retrieval.', source: { page: 1 } })
  expect(data.notes[6].source?.page).toBe(2)
  expect(data.notes[0].source?.bookId).not.toBe(data.notes[6].source?.bookId)
  expect(data.notes[0].links.filter((id) => id === 'idea-6')).toHaveLength(1)
})

test('recovery warns about the name at deletion when restoring an older title', async ({ page }) => {
  await page.goto('/#notes')
  await createNote(page, 'Colour', 'The original idea.')
  await createNote(page, 'Glossary', 'See [[Colour]] and [[COLOUR]].')
  await page.getByRole('article').getByRole('button', { name: 'Colour', exact: true }).first().click()
  await button(page, 'Edit').click()
  const input = page.getByRole('textbox', { name: 'Note title' })
  await input.fill('Chroma')
  await input.press('Control+Enter')
  await expect(page.getByRole('heading', { name: 'Chroma', exact: true })).toBeVisible()
  await button(page, 'Delete main note').click()
  await expect(dialog(page)).toContainText('One note links by title.')
  await dialog(page).getByRole('button', { name: 'Delete main note' }).click()
  await expect(page.getByText('Main note deleted', { exact: true })).toBeVisible()
  await createNote(page, 'CHROMA', 'Different subject.')
  await button(page, 'Settings').click()
  await dialog(page).getByRole('button', { name: 'Note history' }).click()
  await button(page, 'All changes').click()
  await page.getByLabel('Search note history').fill('Colour')
  await expect(page.getByRole('region', { name: 'Version preview' })).toContainText('The original idea.')
  await button(page, 'Restore note').click()
  await expect(dialog(page)).toContainText('Restore as “Colour”')
  await expect(dialog(page)).toContainText('[[Chroma]] still point to the note using that title')
  await button(page, 'Restore note').click()
  await expect(page.getByRole('heading', { name: 'Colour', exact: true })).toBeVisible()
  await page.reload()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes.find((n) => n.title === 'Glossary')?.body).toBe('See [[Chroma]] and [[Chroma]].')
  expect(data.notes.find((n) => n.title === 'CHROMA')?.body).toBe('Different subject.')
})
