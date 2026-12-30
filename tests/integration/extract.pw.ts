import type { Page } from '@playwright/test'
import { createNote, expect, test } from './harness'
import { downloadBackup } from './download'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const text = (page: Page) => page.getByRole('textbox', { name: 'Note', exact: true })
const title = (page: Page) => page.getByRole('textbox', { name: 'Note title', exact: true })
const replace = (page: Page) =>
  page.getByRole('checkbox', { name: 'Replace the original passage with a link' })
const article = (page: Page) => page.getByRole('article')
const body = (page: Page) => article(page).locator(':scope > .prose')
const dialog = (page: Page) => page.getByRole('dialog')
const heading = (page: Page, name: string) =>
  article(page).getByRole('heading', { name, exact: true, level: 1 })

async function choose(page: Page) {
  await page.keyboard.press('x')
  await expect(dialog(page).getByRole('heading', { name: 'Extract an idea' })).toBeVisible()
  await expect(dialog(page).locator('.passage-options > button').first()).toBeFocused()
  await page.keyboard.press('j')
  await page.keyboard.press('Enter')
  await expect(title(page)).toBeFocused()
}
async function selectText(page: Page, selected: string, index = 0) {
  await body(page)
    .locator('p')
    .nth(index)
    .evaluate((p, phrase) => {
      const start = p.firstChild?.textContent?.indexOf(phrase) ?? -1
      if (!p.firstChild || start < 0) throw new Error('Selection missing')
      const selection = document.getSelection()!
      const range = document.createRange()
      range.setStart(p.firstChild, start)
      range.setEnd(p.firstChild, start + phrase.length)
      selection.removeAllRanges()
      selection.addRange(range)
    }, selected)
}
const loop = 'My answer also starts a feedback loop. A missed step tells me exactly where to read again.'
const parent = 'Retrieval practice'
const child = 'Recall can guide the next reading'

test('keyboard extraction preserves source, parent and existing cards, with history to restore a move', async ({
  page,
}) => {
  await page.goto('/#notes/idea-0')
  await expect(button(page, 'Extract idea')).toBeVisible()
  await choose(page)
  await expect(text(page)).toHaveValue(loop)
  await expect(replace(page)).not.toBeChecked()
  await title(page).fill(parent)
  await page.keyboard.press('Control+Enter')
  await expect(dialog(page).getByRole('alert')).toContainText('already uses this title')
  await title(page).fill(child)
  await replace(page).check()
  await expect(dialog(page).locator('mark')).toHaveText('[[' + child + ']]')
  await text(page).fill('When I get one step wrong, I can check just that part.')
  await page.keyboard.press('Control+Enter')
  await expect(heading(page, child)).toBeVisible()
  await expect(article(page)).toContainText('The Art of Memory')
  await expect(article(page)).toContainText('Linked notes · 1')
  await expect(article(page)).toContainText('Backlinks · 1')
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const original = data.notes.find((n) => n.id === 'idea-0')!
  const added = data.notes.find((n) => n.title === child)!
  const reference = data.notes.find((n) => n.id === added.source?.entryId)
  expect(reference?.role).toBe('reference')
  expect(added.source).toEqual({ ...original.source, entryId: reference?.id })
  expect(added.links).toEqual([original.id])
  expect(added.tags).toEqual(original.tags)
  expect(original.body).not.toContain(loop)
  expect(original.body).toContain('[[' + child + ']]')
  expect(data.cards.filter((c) => c.noteId === original.id)).toHaveLength(1)
  expect(data.noteHistory?.[0].note.body).toContain(loop)
  await page.keyboard.press('Escape')
  await page.goBack()
  await expect(heading(page, parent)).toBeVisible()
  await expect(body(page).getByRole('button', { name: child })).toBeVisible()
  await button(page, 'Note history').click()
  await button(page, 'Restore version').click()
  await expect(dialog(page).getByRole('heading', { name: 'Restore version?' })).toBeVisible()
  await button(page, 'Restore version').click()
  await expect(page.getByText(/Note restored/)).toBeVisible()
  await page.reload()
  await expect(body(page)).toContainText(loop)
  await expect(article(page)).toContainText(child)
})

test('a shorter or ambiguous selection only creates a copy, with an optional detached citation', async ({
  page,
}) => {
  await page.goto('/#notes/idea-0')
  await expect(body(page)).toContainText('closed book')
  await selectText(page, 'closed book')
  await button(page, 'Extract idea').click()
  await expect(text(page)).toHaveValue('closed book')
  await expect(replace(page)).toHaveCount(0)
  await page.getByRole('checkbox', { name: /Keep book citation/ }).uncheck()
  await title(page).fill('Testing without cues')
  await page.keyboard.press('Control+Enter')
  await expect(heading(page, 'Testing without cues')).toBeVisible()
  await expect(article(page).locator('.source-quote')).toHaveCount(0)
  await page.goBack()
  await expect(body(page)).toContainText('closed book')
  const duplicate = 'Repeated line.\n\nMiddle.\n\nRepeated line.'
  await createNote(page, 'Loose entries', duplicate)
  await selectText(page, 'Repeated line.', 2)
  await page.keyboard.press('x')
  await expect(text(page)).toHaveValue('Repeated line.')
  await expect(replace(page)).toHaveCount(0)
  await button(page, 'Cancel').click()
  await expect(body(page).locator('p')).toHaveCount(3)
  await button(page, 'Extract idea').click()
  await dialog(page).locator('.passage-options > button').last().click()
  await title(page).fill('Last entry')
  await replace(page).check()
  await page.keyboard.press('Control+Enter')
  await expect(heading(page, 'Last entry')).toBeVisible()
  await page.goBack()
  await expect(body(page).locator('p').first()).toHaveText('Repeated line.')
  await expect(body(page).locator('p').last()).toContainText('Last entry')
})

test('escaping an extraction never queues a replacement when the held draft resumes', async ({
  page,
}) => {
  await page.goto('/#notes/idea-0')
  await expect(button(page, 'Extract idea')).toBeVisible()
  await choose(page)
  await title(page).fill(child)
  await replace(page).check()
  await page.keyboard.press('Escape')
  await expect(body(page)).toContainText(loop)
  await page.reload()
  await button(page, 'New').click()
  await dialog(page)
    .getByRole('button', { name: /Resume main note.*Recall can guide/ })
    .click()
  await expect(text(page)).toHaveValue(loop)
  await expect(replace(page)).toHaveCount(0)
  await page.keyboard.press('Control+Enter')
  await expect(heading(page, child)).toBeVisible()
  await page.goBack()
  await expect(body(page)).toContainText(loop)
  await button(page, 'Edit').click()
  await text(page).fill('An unfinished edit in the original')
  await page.keyboard.press('Escape')
  await choose(page)
  await expect(replace(page)).toHaveCount(0)
  await expect(dialog(page)).toContainText('unfinished edit')
  await button(page, 'Cancel').click()
  await button(page, 'Edit').click()
  await expect(text(page)).toHaveValue('An unfinished edit in the original')
})

test('a phone can extract a distant Markdown block and see the save controls', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/#notes/idea-0')
  await expect(button(page, 'Extract idea')).toBeVisible()
  await button(page, 'Edit').click()
  await text(page).fill(
    Array.from({ length: 45 }, (_, i) => 'Observation **' + i + '** with [[The spacing effect]].').join(
      '\n\n',
    ),
  )
  await page.keyboard.press('Control+Enter')
  await expect(body(page)).toContainText('Observation 44')
  await button(page, 'Extract idea').click()
  await button(page, 'Next page of passages').click()
  await expect(dialog(page).locator('.passage-options > button').first()).toBeFocused()
  await page.keyboard.press('/')
  await page.getByRole('textbox', { name: 'Search passages' }).fill('**41**')
  await page.keyboard.press('Enter')
  await expect(text(page)).toHaveValue('Observation **41** with [[The spacing effect]].')
  await title(page).fill('Spaced observation')
  await replace(page).check()
  await expect(dialog(page).getByRole('button', { name: /Save main note/ })).toBeInViewport()
  expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  await button(page, 'Cancel').click()
  await expect(body(page)).toContainText('Observation 41')
})
