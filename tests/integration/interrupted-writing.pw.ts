import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { rejectWrite, withBlockedWrite } from './blocked'
import { expect, test } from './harness'

test.describe.configure({ timeout: 120_000 })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const box = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const dialog = (p: Page) => p.getByRole('dialog', { name: 'recovery' })
async function committed(p: Page) {
  await button(p, 'Settings').click()
  await expect(button(p, 'Restore backup')).toBeEnabled()
  await p.keyboard.press('Escape')
  await expect(p.getByRole('dialog')).toHaveCount(0)
}
async function interrupt(p: Page, act: () => Promise<void>) {
  const lock = await p.context().newPage()
  await lock.goto('/sun.svg')
  await p.bringToFront()
  await withBlockedWrite(lock, async () => {
    await act()
    await expect(p.getByRole('status').filter({ hasText: 'Keep this tab open' })).toBeVisible()
    p.once('dialog', (d) => d.accept())
    await p.reload({ waitUntil: 'commit' })
  })
  await lock.close()
  await expect(dialog(p)).toBeVisible()
}

async function recall(p: Page) {
  await p.goto('/#flow/idea-0')
  await p.getByRole('button', { name: /Start session/ }).click()
  await p.getByRole('button', { name: /Hide note/ }).click()
}
async function connect(p: Page) {
  await recall(p)
  const answer = box(p, 'Your explanation')
  await answer.fill('Practice the idea with the book closed.')
  await answer.press('Control+Enter')
  await p.getByRole('button', { name: /Connect ideas/ }).waitFor()
  await answer.fill('Then check what was missing.')
  await answer.press('Control+Enter')
  const title = box(p, 'Reflection title')
  const cue = box(p, 'Question for later')
  await expect(title).toBeVisible()
  await committed(p)
  return { title, cue }
}

test('a Flow title and question interrupted by a forced reload can be resumed together once', async ({
  page: p,
}) => {
  const { title, cue } = await connect(p)
  const section = 'The unseen page'
  const question = 'Why do I close the book?'
  await interrupt(p, async () => {
    await title.fill(section)
    await cue.fill(question)
  })
  await expect(dialog(p)).toContainText(section)
  await expect(dialog(p)).toContainText(question)
  const axe = await new AxeBuilder({ page: p })
    .include('.modal-recovery')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations.map((x) => x.id)).toEqual([])
  await button(p, 'Resume in Flow').click()
  await expect(title).toHaveValue(section)
  await expect(cue).toHaveValue(question)
  await expect(p.getByText('Recovered writing saved.')).toBeVisible()
  await expect(p.locator('#new-drafts')).toHaveCount(0)
  await p.reload()
  await expect(dialog(p)).toHaveCount(0)
  await expect(title).toHaveValue(section)
  await expect(cue).toHaveValue(question)
})

test('Back to Read keeps an interrupted explanation as a separate draft', async ({ page: p }) => {
  await recall(p)
  const answer = 'A cue brings the idea back.'
  await committed(p)
  await interrupt(p, async () => {
    await box(p, 'Your explanation').fill(answer)
    await button(p, 'Back').click()
  })
  await expect(dialog(p)).toContainText(answer)
  await expect(button(p, 'Resume in Flow')).toHaveCount(0)
  await button(p, 'Keep as draft').click()
  await expect(p.locator('#new-drafts')).toContainText('1 unfinished draft')
})

test('Save reflection waits for the edited cue, including a deliberate clear', async ({ page: p }) => {
  const { cue } = await connect(p)
  for (const value of ['Which clue would help?', '']) {
    await interrupt(p, async () => {
      await cue.fill(value)
      await cue.press('Control+Enter')
      await expect(button(p, 'Saving…')).toBeDisabled()
      await p.keyboard.press('Control+Enter')
      await expect(cue).toHaveValue(value)
      await expect(p.getByRole('button', { name: /Done/ })).toHaveCount(0)
    })
    await expect(dialog(p)).toContainText(value || 'Question cleared')
    await button(p, 'Resume in Flow').click()
    await expect(cue).toHaveValue(value)
    await committed(p)
    await expect(p.locator('#new-drafts')).toHaveCount(0)
  }
  await p.reload()
  await expect(cue).toHaveValue('')
  const final = 'Why use a clue?'
  await withBlockedWrite(p, async () => {
    await cue.fill(final)
    await cue.press('Control+Enter')
    await expect(button(p, 'Saving…')).toBeDisabled()
  })
  await button(p, 'Create flashcard').click()
  await p.getByRole('combobox', { name: 'Use for this flashcard' }).selectOption('note')
  await expect(box(p, 'Front')).toHaveValue(final)
})

test('editing a pending Flow submission cancels it and a failed note can be retried', async ({
  page: p,
}) => {
  const { cue } = await connect(p)
  const final = 'Which difference matters most?'
  await withBlockedWrite(p, async () => {
    await cue.fill('An earlier prompt')
    await cue.press('Control+Enter')
    await expect(button(p, 'Saving…')).toBeDisabled()
    await expect(button(p, 'End session')).toBeDisabled()
    await p
      .getByRole('navigation', { name: 'Study modes' })
      .getByRole('button', { name: 'Desk' })
      .click()
    await button(p, 'Flow').click()
    await expect(button(p, 'End session')).toBeDisabled()
    await button(p, 'Back').click()
    await expect(button(p, 'End session')).toBeEnabled()
    await p.getByRole('button', { name: /Connect ideas/ }).click()
    await cue.press('Control+Enter')
    await cue.fill(final)
    await expect(button(p, 'End session')).toBeEnabled()
  })
  await committed(p)
  await expect(cue).toHaveValue(final)
  await rejectWrite(p, 'notes')
  await cue.press('Control+Enter')
  await expect(p.getByRole('heading', { name: 'Reflection not saved' })).toBeVisible()
  await expect(button(p, 'Finish')).toBeDisabled()
  await p.keyboard.press('Space')
  await button(p, 'Retry').click()
  await expect(button(p, 'Create flashcard')).toBeVisible()
  await p.reload()
  await button(p, 'Create flashcard').click()
  await p.getByRole('combobox', { name: 'Use for this flashcard' }).selectOption('note')
  await expect(box(p, 'Front')).toHaveValue(final)
})

test('interrupted Studio writing stays under New after dismissal, separate from the saved board', async ({
  page: p,
}) => {
  await p.goto('/#studio')
  const editor = box(p, 'Your synthesis')
  const previous = 'My earlier account.'
  const later = 'Later differences are worth recording.'
  await editor.fill(previous)
  await committed(p)
  await p.setViewportSize({ width: 320, height: 568 })
  await interrupt(p, () => editor.fill(later))
  await expect(dialog(p)).toContainText(later)
  const resume = button(p, 'Resume in Studio')
  await expect(resume).toBeVisible()
  expect(await dialog(p).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await p.keyboard.press('Escape')
  await expect(editor).toHaveValue(previous)
  await expect(p.locator('#new-drafts')).toContainText('1 unfinished draft')
  await p.reload()
  await expect(editor).toHaveValue(previous)
  await expect(dialog(p)).toHaveCount(0)
  await button(p, 'New').click()
  await p.getByRole('button', { name: /Resume main note .*Recovered Studio writing/ }).click()
  await expect(box(p, 'Note')).toHaveValue('Your writing\n' + later)
})

test('hiding an unsaved synthesis keeps it separate from a blind trial', async ({ page: p }) => {
  await p.goto('/#studio')
  const editor = box(p, 'Your synthesis')
  const synthesis = 'Practice changes what we retrieve.'
  await interrupt(p, async () => {
    await editor.fill(synthesis)
    await button(p, 'Hide sources').click()
  })
  await expect(dialog(p).getByText(synthesis)).toBeHidden()
  await dialog(p).getByText('Show earlier writing').click()
  await expect(dialog(p).getByText(synthesis)).toBeVisible()
  await expect(button(p, 'Resume in Studio')).toHaveCount(0)
  await button(p, 'Keep as draft').click()
  await expect(editor).toHaveValue('')
  await button(p, 'New').click()
  await p.getByRole('button', { name: /Resume main note .*Recovered Studio writing/ }).click()
  await expect(box(p, 'Note')).toHaveValue('Your writing\n' + synthesis)
})

test('an interrupted reveal preserves the blind attempt without replacing a synthesis', async ({
  page: p,
}) => {
  await p.goto('/#studio')
  const editor = box(p, 'Your synthesis')
  const synthesis = 'My earlier synthesis.'
  const attempt = 'My blind attempt.'
  await editor.fill(synthesis)
  await committed(p)
  await interrupt(p, async () => {
    await button(p, 'Hide sources').click()
    await editor.fill(attempt)
    await button(p, 'Show sources').click()
  })
  await expect(dialog(p)).toContainText(attempt)
  await expect(dialog(p)).not.toContainText(synthesis)
  await button(p, 'Resume in Studio').click()
  await expect(editor).toHaveValue(synthesis)
  await committed(p)
  await p.reload()
  await p.getByText('Compare with first attempt').click()
  await expect(p.getByText(attempt, { exact: true })).toBeVisible()
})

test('a renamed Studio question cannot put its answer on the earlier board', async ({ page: p }) => {
  await p.goto('/#studio')
  const renamed = 'How do we know a memory changed?'
  const editor = box(p, 'Your synthesis')
  await interrupt(p, async () => {
    await button(p, 'Edit board').click()
    await box(p, 'Research question').fill(renamed)
    await button(p, 'Save changes').click()
    await editor.fill('My new answer.')
  })
  await expect(dialog(p)).toContainText(renamed)
  await expect(dialog(p)).toContainText('My new answer.')
  await expect(button(p, 'Resume in Studio')).toHaveCount(0)
  await button(p, 'Keep as draft').click()
  await expect(editor).toHaveValue('')
})

test('a second reload while resuming reuses only the submitted draft', async ({ page: p }) => {
  await p.goto('/#studio')
  const editor = box(p, 'Your synthesis')
  const same = 'This sentence occurs twice.'
  const count = p.locator('#new-drafts')
  await interrupt(p, () => editor.fill(same))
  await button(p, 'Keep as draft').click()
  await interrupt(p, () => editor.fill(same))
  await expect(count).toContainText('2 unfinished drafts')
  await interrupt(p, () => button(p, 'Resume in Studio').click())
  await expect(count).toContainText('2 unfinished drafts')
  await button(p, 'Resume in Studio').click()
  await expect(editor).toHaveValue(same)
  await committed(p)
  await p.reload()
  await expect(editor).toHaveValue(same)
  await expect(count).toContainText('1 unfinished draft')
})
