import type { Page } from '@playwright/test'
import { createNote, expect, test } from './harness'
import { downloadBackup } from './download'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const input = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const preview = (page: Page) => page.getByRole('region', { name: 'Flashcard ideas' })
const quote = 'A delayed response can lead to overcorrection.'
const question = 'What can a delayed response lead to?'

async function chooseMainNote(page: Page) {
  const picker = page.getByRole('combobox', { name: 'Use for this flashcard' })
  await expect(picker).toBeFocused()
  await picker.selectOption('note')
  // Keep focus on a native picker until the reader is done using arrow keys.
  await expect(picker).toBeFocused()
}

async function start(page: Page, whole = false) {
  await page.keyboard.press('c')
  const front = input(page, 'Front')
  const back = input(page, 'Back')
  if (whole) await chooseMainNote(page)
  else await expect(front).toBeFocused()
  await expect(preview(page)).toBeVisible()
  await button(page, 'Quick templates').click()
  await front.focus()
  return { front, back }
}

async function passageCard(page: Page) {
  await page.goto('/#reader/guide-1')
  await expect(button(page, 'Select text')).toBeVisible()
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString().trim())).toBe(quote)
  return start(page)
}

test('typing on the back immediately after using an idea leaves the suggested front intact', async ({
  page,
}) => {
  await page.goto('/#notes/idea-0')
  await button(page, 'Create flashcard').click()
  await chooseMainNote(page)
  const front = input(page, 'Front')
  const back = input(page, 'Back')
  await button(page, 'Quick templates').click()
  await front.focus()
  // Switch to the answer as soon as the suggestion has populated both sides.
  await back.evaluate((field: HTMLTextAreaElement) => {
    const form = field.closest('form')!
    const applied = new MutationObserver(() => {
      if (!form.textContent?.includes('Undo changes')) return
      applied.disconnect()
      field.focus()
      field.select()
    })
    applied.observe(form, { childList: true, characterData: true, subtree: true })
  })
  await button(page, 'Use template').click()
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  const revised = 'I have to reconstruct the idea before I check it.'
  await page.keyboard.insertText(revised)
  await expect(back).toHaveValue(revised)
  await expect(front).toHaveValue('What does a closed book change?')
})

test('the save action and validation stay in sight on a short laptop and a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/#notes/idea-0')
  await button(page, 'Create flashcard').click()
  const front = input(page, 'Front')
  const save = button(page, 'Save flashcard')
  await chooseMainNote(page)
  await expect(save).toBeInViewport({ ratio: 1 })
  await save.click()
  await expect(front).toBeFocused()
  const alert = page.getByText('Write both a prompt and an answer before saving.')
  await expect(alert).toBeInViewport({ ratio: 1 })
  await expect(save).toBeInViewport({ ratio: 1 })
  await front.fill('What should you do between reading a passage and checking it again?')
  const warning = page.getByText('This deck already has a flashcard with the same prompt.')
  await expect(warning).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(save).toBeInViewport({ ratio: 1 })
  await expect(warning).toBeInViewport({ ratio: 1 })
  await button(page, 'Quick templates').click()
  await button(page, 'Use template').click()
  await expect(front).toHaveValue('What does a closed book change?')
  await expect(warning).toHaveCount(0)
  await expect(save).toBeInViewport({ ratio: 1 })
  await front.press('Control+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
})

test('a selected EPUB sentence offers an editable question and a reversible gap without changing the selection', async ({
  page,
}) => {
  const { front, back } = await passageCard(page)
  await expect(front).toHaveValue('')
  await expect(back).toHaveValue(quote)
  await expect(preview(page)).toContainText(question)
  await front.press('Tab')
  await expect(back).toBeFocused()
  await back.press('Control+Period')
  const gap = 'A delayed response can lead to […].'
  await expect(preview(page)).toContainText(gap)
  await expect(front).toHaveValue('')
  await expect(back).toHaveValue(quote)
  await expect(back).toBeFocused()
  await back.press('Control+Shift+Period')
  await expect(front).toBeFocused()
  await expect(front).toHaveValue(gap)
  await expect(back).toHaveValue('overcorrection')
  await button(page, 'Undo changes').click()
  await expect(front).toBeFocused()
  await expect(front).toHaveValue('')
  await expect(back).toHaveValue(quote)
  await button(page, 'Next idea').click()
  await button(page, 'Use template').click()
  await expect(front).toBeFocused()
  await expect(front).toHaveValue(question)
  const revised = 'What can a delayed response in a feedback loop lead to?'
  await front.fill(revised)
  await front.press('Control+Enter')
  await expect(button(page, 'Practice saved flashcard')).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const card = data.cards.find((c) => c.front === revised)
  expect(card).toMatchObject({ back: 'overcorrection', source: { bookId: 'guide-1', page: 2, quote } })
  expect(card?.schedule).toBeUndefined()
  expect(data.logs).toEqual([])
  expect(data.cards.some((c) => c.front === gap || c.front === question)).toBe(false)
})

test('using a different note discloses the original citation and lets the learner explicitly unlink it', async ({
  page,
}) => {
  const { front, back } = await passageCard(page)
  const linked = page.getByRole('combobox', { name: 'Linked note' })
  const source = page.locator('.lc-form-source')
  const warning = preview(page).locator('.lc-idea-source')
  await expect(warning).toHaveCount(0)
  await linked.selectOption('idea-0')
  await button(page, 'Quick templates').click()
  await preview(page).getByRole('button', { name: 'My note' }).click()
  await expect(button(page, 'Use template')).toHaveAccessibleDescription(
    /doesn’t cite this exact source/,
  )
  await expect(warning).toContainText('keeps the citation below')
  await expect(back).toHaveValue(quote)
  await button(page, 'Use template').click()
  await expect(front).toHaveValue('What does a closed book change?')
  await expect(back).toHaveValue(/rebuild the argument/)
  await expect(source).toContainText('Section 2')
  await expect(source.locator('span')).toHaveAttribute('title', quote)
  await expect(warning).toBeVisible()
  await expect(button(page, 'Unlink source')).toHaveText('Unlink source')
  await button(page, 'Unlink source').click()
  await expect(source).toHaveCount(0)
  await expect(warning).toHaveCount(0)
  await expect(linked).toHaveValue('idea-0')
  await expect(back).toBeFocused()
  await back.press('Control+Enter')
  await expect(button(page, 'Practice saved flashcard')).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const card = data.cards.find((c) => c.front === 'What does a closed book change?')
  expect(card?.noteId).toBe('idea-0')
  expect(card?.source).toBeUndefined()
  expect(data.notes.find((n) => n.id === 'idea-0')?.source?.bookId).toBe('guide-0')
})

test('a saved cue and note stay intact when switching between note and passage ideas', async ({
  page,
}) => {
  await page.goto('/#notes/idea-6')
  await button(page, 'Edit').click()
  await button(page, 'Add question').click()
  const cue = 'How can a delayed thermostat mislead us?'
  await input(page, 'Recall question').fill(cue)
  const original = await input(page, 'Note').inputValue()
  await input(page, 'Recall question').press('Control+Enter')
  await expect(page.getByText('Main note saved', { exact: true })).toBeVisible()
  const { front, back } = await start(page, true)
  await expect(front).toHaveValue(cue)
  await expect(back).toHaveValue(original)
  await expect(preview(page).locator('.lc-idea-source')).toHaveCount(0)
  const edited = 'My draft explanation'
  await back.fill(edited)
  const material = page.getByRole('combobox', { name: 'Use for this flashcard' })
  await material.selectOption('0')
  await button(page, 'Quick templates').click()
  await expect(preview(page)).toContainText(question)
  await expect(front).toHaveValue(cue)
  await expect(back).toHaveValue(edited)
  await button(page, 'Use template').click()
  await expect(front).toBeFocused()
  await expect(front).toHaveValue(question)
  await expect(back).toHaveValue('overcorrection')
  await expect(page.locator('.lc-form-source')).toContainText('Section 2')
  await material.selectOption('note')
  await expect(front).toHaveValue(question)
  await expect(page.getByRole('combobox', { name: 'Linked note' })).toHaveValue('idea-6')
  await expect(page.getByLabel('Deck', { exact: true })).toHaveValue('Systems')
  await expect(page.locator('.lc-form-source')).toHaveCount(0)
  await button(page, 'Undo changes').click()
  await expect(front).toHaveValue(cue)
  await expect(back).toHaveValue(edited)
  await button(page, 'Cancel').click()
})

test('undo after multiple suggestions returns to the last question and answer typed by the learner', async ({
  page,
}) => {
  await page.goto('/#notes')
  await createNote(page, 'Lake glossary', 'Albedo is the fraction of sunlight a surface reflects.')
  const { front, back } = await start(page)
  await front.fill('My original wording')
  await back.fill('My own explanation')
  await back.press('Control+Shift+Period')
  await expect(front).toHaveValue('What does “Albedo” mean?')
  await button(page, 'Next idea').click()
  await button(page, 'Use template').click()
  await expect(back).toHaveValue('Albedo')
  await button(page, 'Undo changes').click()
  await expect(front).toHaveValue('My original wording')
  await expect(back).toHaveValue('My own explanation')
  await button(page, 'Use template').click()
  await front.fill('A revised question')
  await button(page, 'Undo changes').click()
  await expect(front).toHaveValue('A revised question')
  await expect(back).toHaveValue('My own explanation')
  await button(page, 'Next idea').click()
  await button(page, 'Use template').click()
  await button(page, 'Undo changes').click()
  await expect(front).toHaveValue('A revised question')
  await expect(back).toHaveValue('My own explanation')
})

test('a definition reverses into a term prompt, and a saved card has no generator', async ({ page }) => {
  await page.goto('/#notes')
  const definition = 'the fraction of sunlight a surface reflects.'
  const passage = 'Albedo is ' + definition
  await createNote(page, 'Lake glossary', passage)
  const { front, back } = await start(page)
  await expect(preview(page)).toContainText('What does “Albedo” mean?')
  await front.fill('An unfinished question')
  await front.press('Meta+Period')
  await expect(front).toBeFocused()
  await expect(preview(page)).toContainText('Which term fits this description?')
  await front.press('Meta+Shift+Period')
  await expect(front).toHaveValue('Which term fits this description?\n' + definition)
  await expect(back).toHaveValue('Albedo')
  await button(page, 'Undo changes').click()
  await expect(front).toHaveValue('An unfinished question')
  await expect(back).toHaveValue(passage)
  await button(page, 'Use template').click()
  await front.press('Control+Enter')
  await expect(button(page, 'Practice saved flashcard')).toBeVisible()
  await page.goto('/#cards')
  await input(page, 'Search flashcards').fill('Which term fits this description?')
  const row = page.locator('.lc-prompt')
  await expect(row).toHaveCount(1)
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click()
  await button(page, 'Edit').click()
  await expect(back).toHaveValue('Albedo')
  await expect(preview(page)).toHaveCount(0)
})

test('a narrow night editor renders the formula and leaves the full expression on the back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 620 })
  await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
  await page.goto('/#notes')
  const equation = String.raw`\[v = \frac{\Delta x}{\Delta t}\]`
  await createNote(page, 'Kinematics', equation)
  const { front, back } = await start(page)
  await expect(preview(page).locator('.katex math')).toHaveCount(2)
  await expect(back).toHaveValue(equation)
  await button(page, 'Use template').click()
  await expect(front).toBeFocused()
  await expect(front).toHaveValue('Kinematics\nWhat goes on the right-hand side?\n\\[v = ?\\]')
  await expect(back).toHaveValue(equation)
  const dialog = page.getByRole('dialog')
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await button(page, 'Undo changes').click()
  await expect(front).toHaveValue('')
  await expect(back).toHaveValue(equation)
})

test('a lone term asks for a meaning, and attaching an image removes text suggestions', async ({
  page,
}) => {
  await page.goto('/#notes')
  await createNote(page, 'Albedo', 'Albedo')
  const { front, back } = await start(page)
  await expect(preview(page)).toContainText('Add the meaning in your own words.')
  await expect(preview(page)).toContainText('Front idea')
  await button(page, 'Use front').click()
  await expect(back).toBeFocused()
  await expect(back).toHaveValue('')
  await expect(front).toHaveValue('What does “Albedo” mean?')
  await back.press('Control+Enter')
  await expect(page.getByRole('alert')).toContainText('Write both a prompt and an answer')
  await button(page, 'Undo changes').click()
  await expect(front).toHaveValue('')
  await expect(back).toHaveValue('Albedo')
  const buffer = await preview(page).screenshot()
  await page.getByLabel('Image file').setInputFiles({ name: 'Term.png', mimeType: 'image/png', buffer })
  await expect(page.getByRole('region', { name: 'Flashcard image' }).locator('img')).toBeVisible()
  await expect(preview(page)).toHaveCount(0)
  await front.press('Control+Shift+Period')
  await expect(front).toHaveValue('')
  await expect(back).toHaveValue('Albedo')
})
