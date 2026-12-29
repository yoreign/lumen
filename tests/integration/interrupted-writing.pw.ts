import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { withBlockedWrite } from './blocked'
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

test('a Flow title and question interrupted by a forced reload can be resumed together once', async ({
  page: p,
}) => {
  await p.goto('/#flow/idea-0')
  await p.getByRole('button', { name: /Start session/ }).click()
  await p.getByRole('button', { name: /Hide note/ }).click()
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
  await p.getByRole('button', { name: /Resume note .*Recovered Studio writing/ }).click()
  await expect(box(p, 'Note')).toHaveValue('Your writing\n' + later)
})
