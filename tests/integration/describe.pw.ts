import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect, createNote } from './harness'
import { downloadBackup } from './download'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const panel = (p: Page) => p.locator('.atlas-panel')
const edit = (p: Page) => p.getByRole('dialog')
const noun = 'Feedback loops'
const text = 'Each attempt tells us where to focus the next practice.'
test('Atlas descriptions stay directed, searchable and available as cards across workspaces', async ({
  page,
}) => {
  await page.goto('/#atlas')
  await expect(panel(page).getByRole('heading', { name: 'Retrieval practice' })).toBeVisible()
  await page.keyboard.press('y')
  const search = edit(page).getByLabel('Find a connection')
  await search.fill(noun)
  await search.press('Enter')
  const link = edit(page).getByLabel('Relationship')
  await expect(link).toBeFocused()
  await link.fill('can close')
  const reason = edit(page).getByLabel('Why are these connected?')
  await reason.fill(text)
  await edit(page).getByLabel('Also create a flashcard').check()
  const question = edit(page).getByLabel('Review question')
  const front = 'How can retrieval practice inform your next attempt?'
  await question.fill(front)
  await expect(edit(page).getByRole('region', { name: 'Review answer' })).toContainText(text)
  await question.press('Control+Enter')
  await expect(panel(page).getByText('→ can close')).toBeVisible()
  await expect(page.locator('.atlas-node').filter({ hasText: noun })).toContainText('→ can close')
  await panel(page).getByRole('button', { name: 'Feedback loops → can close', exact: true }).click()
  await expect(panel(page).getByText('← can close')).toBeVisible()
  await button(page, 'Open main note').click()
  await expect(page.locator('.note-related').getByText(text).first()).toBeVisible()
  await page.keyboard.press('Control+k')
  const find = edit(page).getByLabel('Search workspace')
  await find.fill('tells us where to focus')
  await find.press('Enter')
  await expect(page.getByRole('heading', { name: 'Retrieval practice' })).toBeVisible()
  await page.reload()
  await expect(page.locator('.note-related').getByText(text).first()).toBeVisible()
  await button(page, 'Settings').click()
  const copy = await downloadBackup(page)
  expect(copy.data.cards.at(-1)).toMatchObject({
    front,
    back: 'Retrieval practice can close Feedback loops\n\n' + text,
    deck: 'Connections',
    noteId: 'idea-0',
  })
  expect(copy.data.notes[0].descriptions?.at(-1)).toMatchObject({
    to: 'idea-5',
    label: 'can close',
    reason: text,
  })
})
test('a narrow link editor preserves unfinished changes and removes only the description', async ({
  page,
}) => {
  await page.goto('/#atlas')
  await button(page, 'Edit description for The spacing effect').click()
  await page.setViewportSize({ width: 320, height: 660 })
  await expect(edit(page).getByLabel('Relationship')).toHaveValue('pairs with')
  await button(page, 'Reverse direction').click()
  await expect(edit(page).locator('.describe-pair p').first()).toHaveText('The spacing effect')
  await button(page, 'Reverse direction').click()
  await edit(page).getByRole('button', { name: 'supports' }).click()
  await page.keyboard.press('Escape')
  await button(page, 'Keep editing').click()
  await expect(edit(page).getByLabel('Relationship')).toHaveValue('supports')
  await expect
    .poll(() => edit(page).evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  const report = await new AxeBuilder({ page })
    .include('dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    report.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([])
  await button(page, 'Save description').click()
  await page.setViewportSize({ width: 1400, height: 900 })
  await expect(panel(page).getByText('→ supports')).toBeVisible()
  await button(page, 'Edit description for The spacing effect').click()
  await button(page, 'Remove description').click()
  await button(page, 'Remove description').click()
  await expect(page.locator('.atlas-node').filter({ hasText: 'The spacing effect' })).not.toContainText(
    'supports',
  )
  await expect(button(page, 'Describe link with The spacing effect')).toBeVisible()
})

test('a reciprocal backlink uses its own label, reason and editor direction', async ({ page }) => {
  await page.goto('/#notes/idea-0')
  const title = 'The spacing effect'
  const related = page.locator('.note-related').filter({ has: button(page, title) })
  await expect(related).toHaveCount(2)
  await expect(related.first()).toContainText('pairs with')
  await expect(
    related.first().getByRole('button', { name: title, exact: true }),
  ).toHaveAccessibleDescription(/pairs with/)
  await expect(related.last()).not.toContainText('pairs with')
  await related
    .last()
    .getByRole('button', { name: 'Describe link with ' + title })
    .click()
  await expect(edit(page).locator('.describe-pair p').first()).toHaveText(title)
  const relationship = edit(page).getByLabel('Relationship')
  await expect(relationship).toHaveValue('')
  await button(page, 'Reverse direction').click()
  await expect(relationship).toBeFocused()
  await expect(relationship).toHaveValue('pairs with')
  await button(page, 'Reverse direction').click()
  await expect(relationship).toBeFocused()
  await relationship.fill('helps schedule')
  await edit(page).getByLabel('Why are these connected?').fill('Plan a second attempt after a delay.')
  await page.keyboard.press('Control+Enter')
  await expect(related.first()).toContainText('→ pairs with')
  await expect(related.last()).toContainText('← helps schedule')
  await expect(related.last()).toContainText('Plan a second attempt')
  await related
    .last()
    .getByRole('button', { name: 'Edit description for ' + title })
    .click()
  await expect(relationship).toHaveValue('helps schedule')
  await relationship.fill('helps time')
  await page.keyboard.press('Control+Enter')
  await related.last().getByRole('button', { name: title, exact: true }).click()
  await button(page, 'Note history').click()
  const find = page.getByLabel('Search note history')
  await find.fill('helps schedule')
  await expect(
    edit(page)
      .getByText(/helps schedule/)
      .first(),
  ).toBeVisible()
})
test('a closed edit can’t undo a later local wiki rename or erase its explanation', async ({ page }) => {
  await page.goto('/#notes')
  const title = 'Why does a delayed recall test matter?'
  const body = page.getByRole('textbox', { name: 'Note', exact: true })
  await createNote(page, title, 'Use [[The spacing effect]].')
  await button(page, 'Describe link with The spacing effect').click()
  await edit(page).getByLabel('Relationship').fill('illustrates')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.note-related')).toContainText('illustrates')
  await button(page, 'Edit').click()
  const held = 'Use [[The spacing effect]]. An unfinished hypothesis.'
  await body.fill(held)
  await body.press('Escape')
  await page
    .locator('.note-related')
    .getByRole('button', { name: 'The spacing effect', exact: true })
    .click()
  await button(page, 'Edit').click()
  const name = page.getByRole('textbox', { name: 'Note title' })
  await name.fill('Spaced learning')
  await name.press('Control+Enter')
  await page.locator('.note-related').getByRole('button', { name: title, exact: true }).click()
  await button(page, 'Edit').click()
  await expect(body).toHaveValue('Use [[Spaced learning]].')
  await body.press('Escape')
  await expect(page.locator('.note-related')).toContainText('illustrates')
  await button(page, 'New').click()
  await page.getByRole('button', { name: /Resume main note/ }).click()
  await expect(name).toHaveValue(title + ' (local draft)')
  await expect(body).toHaveValue(held)
  await body.press('Escape')
  await button(page, 'Settings').click()
  await button(page, 'Remove examples').click()
  await button(page, 'Remove examples').click()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  // Renaming a starter note makes it the learner's own. Both the live
  // relationship and its explanation survive removing the other examples.
  expect(data.notes).toHaveLength(2)
  const renamed = data.notes.find((n) => n.title === 'Spaced learning')!
  expect(data.notes.find((n) => n.title === title)?.descriptions).toEqual([
    { to: renamed.id, label: 'illustrates' },
  ])
})
