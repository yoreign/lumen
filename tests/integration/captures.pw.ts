import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { downloadBackup } from './download'
import { rejectWrite, withBlockedWrite } from './blocked'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const dialog = (p: Page) => p.getByRole('dialog')
const notePage = (p: Page) => p.getByRole('article')
const readingArea = (p: Page) => p.getByRole('region', { name: 'Reading area' })
async function jump(p: Page, key: string) {
  await p.keyboard.press('g')
  await p.keyboard.press(key)
}
async function shelf(p: Page) {
  await p.goto('/#reader/guide-1')
  await expect(button(p, 'Select text')).toBeVisible()
}
async function selection(p: Page, intent: string) {
  await p.keyboard.press('s')
  await p.keyboard.press('ArrowDown')
  await expect(p.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  const quote = await p.evaluate(() => window.getSelection()?.toString().trim() ?? '')
  expect(quote.length).toBeGreaterThan(20)
  await p.keyboard.press(intent)
  return quote
}
async function backup(p: Page) {
  await button(p, 'Settings').click()
  return (await downloadBackup(p)).data
}
const fleeting = 'Could an earlier change still be in transit?'
const claim = 'A delay can hide the effect of an adjustment'
const gloss =
  'Changing the tap again before the last adjustment reaches my hand can lead to overshooting.'

test('jot while reading, develop two ideas and file the original without losing links', async ({
  page: p,
}) => {
  await shelf(p)
  const location = p.url()
  await jump(p, 'j')
  const thought = field(p, 'Fleeting thought')
  await expect(thought).toBeFocused()
  await thought.fill(fleeting)
  await thought.press('Control+Enter')
  await expect(button(p, 'Open saved fleeting note')).toBeVisible()
  expect(p.url()).toBe(location)
  await jump(p, 'i')
  const detail = notePage(p)
  await expect(detail).toContainText(fleeting)
  await expect(detail).toContainText('Fleeting note')
  for (const title of [claim, 'Pauses improve some kinds of feedback']) {
    await p.keyboard.press('x')
    await expect(dialog(p)).toContainText('Create main note')
    await expect(dialog(p)).toContainText(fleeting)
    await expect(field(p, 'Note')).toHaveValue('')
    await field(p, 'Note title').fill(title)
    await field(p, 'Note').fill(gloss)
    await p.keyboard.press('Control+Enter')
    await expect(detail.getByRole('heading', { name: title })).toBeVisible()
    await expect(p.locator('.toast')).toContainText('Main note saved')
    await expect(p.locator('.toast')).toContainText('File fleeting note')
    await expect(button(p, 'Open saved main note')).toHaveCount(0)
    await expect(detail).toContainText('Linked notes · 1')
    await jump(p, 'i')
    await expect(detail.getByRole('heading', { name: fleeting })).toBeVisible()
  }
  await expect(detail).toContainText('Backlinks · 2')
  await detail.getByRole('button', { name: 'File fleeting note' }).click()
  await expect(p.getByRole('heading', { name: 'Inbox clear' })).toBeVisible()
  await p.getByLabel('Filter note type').selectOption('fleeting')
  await expect(detail).toContainText('Filed')
  await p.reload()
  await expect(detail).toContainText(fleeting)
  await button(p, 'Return to Inbox').click()
  await expect(button(p, 'File fleeting note')).toBeVisible()
  const data = await backup(p)
  const capture = data.notes.find((n) => n.title === fleeting)!
  expect(capture.role).toBe('fleeting')
  expect(capture.filed).toBeFalsy()
  expect(data.notes.filter((n) => n.links.includes(capture.id))).toHaveLength(2)
  expect(data.noteHistory?.filter((h) => h.note.id === capture.id)).toHaveLength(2)
  expect(data.cards).toHaveLength(12)
})

test('a front idea moves a copied question but preserves a written answer on a phone', async ({
  page: p,
}) => {
  const question = 'Is a shadow sharper near the lamp or the wall?'
  const answer = 'Move the object closer to the wall to make a sharper shadow.'
  const own = 'How can I sharpen a shadow from a wide lamp?'
  await p.setViewportSize({ width: 390, height: 730 })
  await shelf(p)
  await jump(p, 'j')
  await field(p, 'Fleeting thought').fill(question)
  await button(p, 'Save to Inbox').click()
  await button(p, 'Open saved fleeting note').click()
  await notePage(p).getByRole('button', { name: 'Create flashcard' }).click()
  const front = field(p, 'Front')
  const back = field(p, 'Back')
  await expect(back).toHaveValue(question)
  await button(p, 'Quick templates').click()
  await button(p, 'Use front').click()
  await expect(front).toHaveValue(question)
  await expect(back).toHaveValue('')
  await expect(back).toBeFocused()
  await button(p, 'Undo changes').click()
  await front.fill(own)
  await back.fill(answer)
  await expect(dialog(p)).toContainText('Keeps your answer.')
  await expect(dialog(p)).not.toContainText('Add a checkable answer')
  await back.press('Control+Shift+Period')
  await expect(front).toHaveValue(question)
  await expect(back).toHaveValue(answer)
  await expect(button(p, 'In editor')).toBeDisabled()
  await button(p, 'Undo changes').click()
  await expect(front).toHaveValue(own)
  await expect(back).toHaveValue(answer)
})

for (const from of ['Margin comment', 'Topics']) {
  test('G O opens a reference immediately after Ctrl+Enter from ' + from, async ({ page: p }) => {
    await shelf(p)
    const quote = await selection(p, 'm')
    await field(p, 'Topics').fill('#feedback #delays')
    await field(p, 'Margin comment').fill(gloss)
    await field(p, from).press('Control+Enter')
    await expect(button(p, 'Open saved reference entry')).toBeVisible()
    await expect(readingArea(p)).toBeFocused()
    await jump(p, 'o')
    await expect(notePage(p).getByRole('button', { name: '#feedback', exact: true })).toBeVisible()
    await expect(notePage(p).getByRole('button', { name: '#delays', exact: true })).toBeVisible()
    await expect(notePage(p)).toContainText(quote)
    await expect(notePage(p)).toContainText(gloss)
    await expect(button(p, 'New')).not.toHaveAccessibleDescription(/unfinished/)
  })
}

test('a narrow notebook keeps the saved row focused for keyboard navigation', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 568 })
  await shelf(p)
  await selection(p, 'm')
  await field(p, 'Topics').fill('#feedback')
  await field(p, 'Margin comment').fill(gloss)
  await field(p, 'Margin comment').press('Control+Enter')
  await expect(button(p, 'Open saved reference entry')).toBeVisible()
  await expect(p.locator('.reader-linked').filter({ hasText: gloss })).toBeFocused()
  await jump(p, 'o')
  await expect(notePage(p)).toContainText(gloss)
  await expect(notePage(p)).toContainText('#feedback')
})

test('a delayed margin save respects a moved focus and a later submission', async ({ page: p }) => {
  await shelf(p)
  await selection(p, 'm')
  const topics = field(p, 'Topics')
  const body = field(p, 'Margin comment')
  await body.fill(gloss)
  await withBlockedWrite(p, async () => {
    await body.press('Control+Enter')
    await expect(body).toHaveValue('')
    await topics.focus()
  })
  await expect(button(p, 'Open saved reference entry')).toBeVisible()
  await expect(topics).toBeFocused()
  await button(p, 'Dismiss confirmation').click()
  await body.fill(claim)
  // Both writes settle together. Only the last one should move focus.
  await withBlockedWrite(p, async () => {
    await body.press('Control+Shift+Enter')
    await expect(body).toHaveValue('')
    await body.fill(fleeting)
    await body.press('Control+Enter')
  })
  await expect(button(p, 'Open saved reference entry')).toBeVisible()
  await expect(dialog(p)).toHaveCount(0)
  await expect(readingArea(p)).toBeFocused()
  await jump(p, 'o')
  await expect(notePage(p)).toContainText(fleeting)
})

test('a single margin shortcut hands off the exact saved reference to a factual card', async ({
  page: p,
}) => {
  await shelf(p)
  const quote = await selection(p, 'm')
  await field(p, 'Topics').fill('#Feedback #HOME, feedback')
  const body = field(p, 'Margin comment')
  await body.fill(gloss)
  await body.press('Control+Shift+Enter')
  await expect(field(p, 'Back')).toHaveValue(gloss)
  await expect(p.locator('.lc-form-source')).toContainText('Living Systems')
  const question = 'What can a slow tap teach us about feedback?'
  await field(p, 'Front').fill(question)
  await p.keyboard.press('Control+Enter')
  await expect(button(p, 'Practice saved flashcard')).toBeVisible()
  await expect(body).toHaveValue('')
  await expect(readingArea(p)).toBeFocused()
  await jump(p, 'o')
  const practice = p.getByRole('region', { name: 'Practice', exact: true })
  await expect(practice).toContainText(question)
  await p.keyboard.press('Space')
  await expect(practice).toContainText(gloss)
  await p.keyboard.press('4')
  await button(p, 'Done').click()
  await p
    .getByRole('button', { name: /^Reference notes/ })
    .first()
    .click()
  await p
    .getByRole('button', { name: /Living Systems/ })
    .first()
    .click()
  const entry = p.getByRole('region', { name: 'Reference note' })
  await expect(entry).toContainText(quote)
  await expect(entry).toContainText(gloss)
  await p.keyboard.press('Escape')
  const data = await backup(p)
  const note = data.notes.find((n) => n.body === gloss)!
  expect(note.role).toBe('reference')
  expect(note.tags).toEqual(['feedback', 'home'])
  expect(note.source).toMatchObject({
    bookId: 'guide-1',
    page: 2,
    quote,
    start: expect.any(Number),
    end: expect.any(Number),
  })
  const linked = data.cards.filter((c) => c.source?.entryId === note.id)
  expect(linked).toHaveLength(1)
  expect(linked[0].source).toEqual(note.source)
  expect(linked[0].schedule).toBeUndefined()
  expect(data.logs).toEqual([])
})

test('margin Develop preserves source and observations independently of a new claim', async ({
  page: p,
}) => {
  await shelf(p)
  const quote = await selection(p, 'm')
  await field(p, 'Margin comment').fill(gloss)
  await button(p, 'Create main note').click()
  await expect(dialog(p)).toContainText(gloss)
  await expect(dialog(p)).toContainText(quote)
  await field(p, 'Note title').fill(claim)
  await field(p, 'Note').fill('Before acting, consider whether the prior change has arrived yet.')
  await p.keyboard.press('Control+Enter')
  await expect(p.getByText('Main note saved', { exact: true })).toBeVisible()
  await expect(readingArea(p)).toBeFocused()
  await jump(p, 'o')
  await expect(notePage(p)).toContainText(claim)
  await expect(notePage(p)).toContainText(quote)
  const data = await backup(p)
  const reference = data.notes.find((n) => n.body === gloss)!
  const main = data.notes.find((n) => n.title === claim)!
  expect(reference.role).toBe('reference')
  expect(main.role ?? 'main').toBe('main')
  expect(main.source).toEqual(reference.source)
  expect(main.sources).toEqual([reference.source])
  expect(main.links).not.toContain(reference.id)
  expect(data.cards).toHaveLength(12)
})

test('a phone retains an interrupted fleeting draft and a retried reference stays a separate entry', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 568 })
  await shelf(p)
  await jump(p, 'j')
  await field(p, 'Fleeting thought').fill(fleeting)
  await p.keyboard.press('Escape')
  await p.reload()
  await button(p, 'New').click()
  await p.getByRole('button', { name: /Resume fleeting note/ }).click()
  await expect(field(p, 'Note')).toHaveValue(fleeting)
  await expect(p.getByLabel('Note type', { exact: true })).toHaveValue('fleeting')
  expect(await dialog(p).evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1)
  await p.keyboard.press('Control+Enter')
  await expect(button(p, 'Open saved fleeting note')).toBeVisible()
  await selection(p, 'n')
  await expect(field(p, 'Comment')).toBeFocused()
  await field(p, 'Topics').fill('#feedback')
  await field(p, 'Comment').fill(gloss)
  await rejectWrite(p, 'notes')
  await p.keyboard.press('Control+Enter')
  await button(p, 'Retry').click()
  await button(p, 'Open saved reference entry').click()
  await expect(notePage(p)).toContainText('Reference entry')
  await button(p, 'Flag for Inbox').click()
  await expect(button(p, 'Remove flag')).toBeVisible()
  await button(p, 'Remove flag').click()
  await expect(p.getByText('Flag removed', { exact: true })).toBeVisible()
  await p.reload()
  await expect(notePage(p)).toContainText(gloss)
  await expect(notePage(p)).toContainText('#feedback')
  await expect(button(p, 'File fleeting note')).toHaveCount(0)
  await jump(p, 'i')
  const list = p.locator('.notes-list')
  await expect(list).toContainText(fleeting)
  await expect(list).not.toContainText(gloss)
  expect(await p.locator('main').evaluate((m) => m.scrollWidth - m.clientWidth)).toBeLessThanOrEqual(1)
})

for (const via of ['margin', 'full editor']) {
  test(
    'failed ' + via + ' submission and next margin draft survive a forced reload separately',
    async ({ page: p }) => {
      await shelf(p)
      const quote = await selection(p, 'm')
      const second = 'Check the water on the far side of the pot too.'
      const body = field(p, 'Margin comment')
      await body.fill(gloss)
      await field(p, 'Topics').fill('#feedback #warm water')
      if (via === 'full editor') {
        await button(p, 'Full editor').click()
        await expect(field(p, 'Comment')).toHaveValue(gloss)
        await expect(dialog(p).getByLabel('Topics', { exact: true })).toHaveValue(
          '#feedback #warm water',
        )
      }
      await rejectWrite(p, 'notes')
      await p.keyboard.press('Control+Enter')
      await expect(button(p, 'Retry')).toBeVisible()
      await expect(body).toHaveValue('')
      await body.fill(second)
      await expect(button(p, 'New')).toHaveAccessibleDescription(/1 unfinished/)
      p.once('dialog', (prompt) => prompt.accept())
      await p.reload()
      const menu = button(p, 'New')
      await expect(menu).toHaveAccessibleDescription(/2 unfinished/)
      await menu.click()
      await p.getByRole('button', { name: /Resume reference entry.*Changing the tap/i }).click()
      await expect(field(p, 'Comment')).toHaveValue(gloss)
      await expect(dialog(p).getByLabel('Topics', { exact: true })).toHaveValue('#feedback #warm water')
      await p.keyboard.press('Control+Enter')
      await expect(button(p, 'Open saved reference entry')).toBeVisible()
      await p.keyboard.press('m')
      await expect(body).toHaveValue(second)
      await expect(field(p, 'Topics')).toHaveValue('')
      await body.press('Control+Enter')
      await expect(menu).not.toHaveAccessibleDescription(/unfinished/)
      await expect(p.getByText('Comment saved · Section 2', { exact: true })).toBeVisible()
      const data = await backup(p)
      expect(data.notes.filter((n) => n.body === gloss || n.body === second)).toHaveLength(2)
      expect(data.notes.find((n) => n.body === gloss)).toMatchObject({
        source: { quote },
        tags: ['feedback', 'warm water'],
      })
      expect(data.notes.find((n) => n.body === second)?.tags).toEqual([])
    },
  )
}

test('a rejected reference save cannot start an orphaned card or steal focus on retry', async ({
  page: p,
}) => {
  await shelf(p)
  await selection(p, 'm')
  const body = field(p, 'Margin comment')
  await body.fill(gloss)
  await rejectWrite(p, 'notes')
  await body.press('Control+Shift+Enter')
  await expect(button(p, 'Retry')).toBeVisible()
  await expect(body).toBeFocused()
  await expect(dialog(p)).toHaveCount(0)
  await withBlockedWrite(p, async () => {
    await button(p, 'Retry').click()
    await body.fill(fleeting)
  })
  await expect(button(p, 'Open saved reference entry')).toBeVisible()
  await expect(dialog(p)).toHaveCount(0)
  await expect(body).toBeFocused()
  await expect(body).toHaveValue(fleeting)
  await button(p, 'Open saved reference entry').click()
  await button(p, 'Create flashcard').click()
  await expect(field(p, 'Back')).toHaveValue(gloss)
  await expect(p.locator('.lc-form-source')).toContainText('Living Systems')
})

test('Save and file develops the middle capture and advances within the inbox in one write', async ({
  page: p,
}) => {
  await shelf(p)
  for (const thought of ['Third in queue', 'Second in queue', 'First in queue']) {
    await jump(p, 'j')
    await field(p, 'Fleeting thought').fill(thought)
    await p.keyboard.press('Control+Enter')
    await expect(dialog(p)).toHaveCount(0)
  }
  await jump(p, 'i')
  await expect(notePage(p)).toContainText('First in queue')
  await p.keyboard.press('j')
  await expect(notePage(p)).toContainText('Second in queue')
  await p.keyboard.press('x')
  await field(p, 'Note title').fill(claim)
  await field(p, 'Note').fill(gloss)
  await expect(button(p, 'Save & file')).toBeVisible()
  await rejectWrite(p, 'notes')
  await p.keyboard.press('Control+Shift+Enter')
  await button(p, 'Retry').click()
  await expect(button(p, 'Open saved main note')).toBeVisible()
  await expect(notePage(p)).toContainText('Third in queue')
  await p.keyboard.press('f')
  await expect(notePage(p)).toContainText('First in queue')
  const data = await backup(p)
  const first = data.notes.find((n) => n.title === 'First in queue')
  const second = data.notes.find((n) => n.title === 'Second in queue')!
  expect(first?.filed).toBeFalsy()
  expect(second.filed).toBe(true)
  expect(data.notes.filter((n) => n.links.includes(second.id)).map((n) => n.title)).toEqual([claim])
  expect(data.notes.find((n) => n.title === 'Third in queue')?.filed).toBe(true)
})
