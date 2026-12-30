import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { downloadBackup } from './download'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const step = (p: Page) => p.getByRole('complementary', { name: 'Selected step' })
const links = (p: Page) => p.getByRole('region', { name: 'Note relationships' })
const related = (p: Page) => p.getByRole('combobox', { name: 'Linked note to explore' })

async function sample(p: Page) {
  await p.goto('/#maps')
  await button(p, 'Try sample train').click()
  await expect(step(p)).toContainText('Fluency and familiarity')
  await p.keyboard.press('l')
  await expect(links(p)).toBeVisible()
}
async function saved(p: Page) {
  await button(p, 'Settings').click()
  return (await downloadBackup(p)).data
}

test('the pair chosen in Links travels from a diagram to the outline and into Flow', async ({
  page: p,
}) => {
  await sample(p)
  await expect(links(p)).toContainText('Backlink')
  await expect(links(p)).toContainText('Retrieval practice can expose Fluency and familiarity')
  await expect(links(p)).toContainText('A familiar explanation may be hard to produce unaided.')
  await expect(related(p)).toHaveValue('idea-0')
  await p.keyboard.press('Enter')
  await expect(step(p).getByRole('heading')).toHaveText('Retrieval practice')
  await expect(links(p)).toContainText('Outgoing link')
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('ArrowRight')
  await expect(related(p)).toHaveValue('idea-5')
  await expect(p.locator('.map-vertex[data-partner=true]')).toContainText('Feedback loops')
  await p.keyboard.press('v')
  await expect(p.locator('.map-outline [data-partner=true]')).toContainText('Feedback loops')
  await p.locator('.map-outline [aria-current]').click()
  await p.keyboard.press('f')
  await expect(p.getByLabel('First idea')).toHaveValue('idea-0')
  await expect(p.getByLabel('Second idea')).toHaveValue('idea-5')
  await expect(field(p, 'Your explanation')).toHaveValue('')
  await p.keyboard.press('Escape')
  await expect(step(p).getByRole('heading')).toHaveText('Retrieval practice')
  const data = await saved(p)
  expect(
    data.boards?.find((b) => b.id === 'sample-train')?.structure?.steps.map((s) => s.noteId),
  ).toEqual(['idea-3', 'idea-0', 'idea-2', 'idea-5', 'idea-6', 'idea-1'])
  expect(data.logs).toEqual([])
  expect(data.cards).toHaveLength(12)
})

test('edit an incoming description in place and keep the original direction for its card', async ({
  page: p,
}) => {
  await sample(p)
  await links(p)
    .getByRole('button', { name: /Backlink/ })
    .click()
  const dialog = p.getByRole('dialog')
  const label = dialog.getByLabel('Relationship')
  await expect(label).toHaveValue('can expose')
  await label.fill('helps test')
  const reason = 'An attempted explanation can reveal a gap in understanding.'
  await dialog.getByLabel('Why are these connected?').fill(reason)
  await dialog.getByLabel('Also make a review card').check()
  const question = dialog.getByLabel('Review question')
  await question.fill('What can an unaided explanation test?')
  await question.press('Control+Enter')
  await expect(links(p)).toContainText('Retrieval practice helps test Fluency and familiarity')
  await expect(links(p)).toContainText(reason)
  await p.keyboard.press('Escape')
  await expect(links(p)).toHaveCount(0)
  await expect(step(p)).toContainText('Fluency and familiarity')
  const data = await saved(p)
  expect(data.notes.find((n) => n.id === 'idea-0')?.descriptions).toContainEqual({
    to: 'idea-3',
    label: 'helps test',
    reason,
  })
  expect(data.cards.at(-1)).toMatchObject({
    noteId: 'idea-0',
    front: 'What can an unaided explanation test?',
    back: 'Retrieval practice helps test Fluency and familiarity\n\n' + reason,
  })
})

test('the newly described pair stays selected for keyboard placement and comparison', async ({
  page: p,
}) => {
  await sample(p)
  await p.keyboard.press('j')
  await expect(step(p).getByRole('heading')).toHaveText('Retrieval practice')
  await p.keyboard.press('u')
  await button(p, 'Elsewhere').click()
  const candidate = field(p, 'Filter possible links')
  await candidate.fill('Selective attention')
  await expect(p.getByRole('group', { name: 'Possible links' })).toContainText('Selective attention')
  await candidate.press('Enter')
  const label = field(p, 'Relationship')
  await label.fill('can depend on')
  await label.press('Control+Enter')
  await expect(links(p)).toBeFocused()
  await expect(links(p)).toContainText('Retrieval practice can depend on Selective attention')
  await expect(step(p)).toContainText('2 of 6')
  await p.keyboard.press('Shift+Enter')
  await expect(step(p).getByRole('heading')).toHaveText('Selective attention')
  await expect(step(p)).toContainText('7 of 7')
  await p.keyboard.press('f')
  await expect(p.getByLabel('First idea').locator('option:checked')).toHaveText('7. Selective attention')
  await expect(p.getByLabel('Second idea')).toHaveValue('idea-0')
})

test('a new claim offers its linked margin note on the first map and a way to reveal other matches', async ({
  page: p,
}) => {
  const title = 'Slow tap'
  const claim = 'A delay can conceal a prior adjustment'
  const map = 'What should I check before making another change?'
  const keys = async (...keys: string[]) => {
    for (const key of keys) await p.keyboard.press(key)
  }
  await p.goto('/#reader/guide-1')
  await expect(button(p, 'Select text')).toBeVisible()
  await keys('g', 'j')
  await field(p, 'Fleeting thought').fill('An unrelated sketch about glaciers')
  await keys('Control+Enter')
  await expect(button(p, 'Open saved note')).toBeVisible()
  await keys('s', 'ArrowDown', 'm')
  await field(p, 'Title for margin note').fill(title)
  await field(p, 'Margin note').fill('The previous turn may still be changing the temperature.')
  await button(p, 'Develop').click()
  await field(p, 'Note title').fill(claim)
  await field(p, 'Note').fill('Wait for the tap to respond before turning it again.')
  await keys('Control+Enter')
  await expect(p.getByText('Note saved', { exact: true })).toBeVisible()
  await keys('g', 'o')
  await expect(p.getByRole('article').getByRole('heading', { name: claim })).toBeVisible()
  await keys('t')
  await button(p, 'New map').click()
  await field(p, 'Map title').fill(map)
  await button(p, 'Create map').click()
  const ref = step(p).getByRole('button', { name: /Linked reference/ })
  await expect(ref).toContainText(title)
  await p.setViewportSize({ width: 320, height: 650 })
  await button(p, 'Add notes').click()
  const dialog = p.getByRole('dialog')
  await expect(dialog.locator('.map-results button').first()).toContainText(title)
  await expect(dialog.locator('.map-results button').first()).toContainText('Linked to selected step')
  const query = field(p, 'Find notes to add')
  await query.fill('glaciers')
  await expect(dialog).toContainText('One fleeting note matches the search.')
  await expect(button(p, 'Show it')).toBeVisible()
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await query.press('Enter')
  await expect(dialog.locator('.map-results')).toContainText('An unrelated sketch')
  await keys('Escape')
  await ref.click()
  await expect(links(p)).toContainText('Outside map · Reference note')
  await expect(links(p)).toContainText(title)
  await expect(button(p, 'Think')).toBeDisabled()
  await expect(button(p, 'Open note')).toBeVisible()
  expect(await links(p).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await button(p, 'Add to map').click()
  await expect(step(p).getByRole('heading')).toHaveText(title)
  await expect(button(p, 'Think')).toBeEnabled()
  await keys('l')
  await expect(links(p)).toContainText('Backlink')
  await expect(links(p)).toContainText(claim)
  await expect(links(p)).toContainText('Step 1 · Main note')
  await p.setViewportSize({ width: 1280, height: 780 })
  const data = await saved(p)
  const main = data.notes.find((n) => n.title === claim)!
  const note = data.notes.find((n) => n.title === title)!
  expect(main.links).toEqual([note.id])
  expect(note.links).toEqual([])
  expect(main.source).toEqual(note.source)
  expect(data.boards?.find((b) => b.title === map)?.structure?.steps.map((s) => s.noteId)).toEqual([
    main.id,
    note.id,
  ])
})
