import type { Page } from '@playwright/test'
import { expect, goToDesk, test } from './harness'
import { downloadBackup } from './download'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const tip = (p: Page) => p.getByRole('complementary', { name: 'Study guide tip' })
const home = (p: Page) => p.getByRole('region', { name: 'Continue thinking' })
const next = (p: Page) => p.getByRole('region', { name: 'From reading to writing' })
const sample = 'When should I close the book?'
const first = 'Fluency and familiarity'
const draft = 'The page is a cue. I should close it before I try to explain the idea.'
const jump = async (p: Page, to: string) => {
  await p.keyboard.press('g')
  await p.keyboard.press(to)
}

test('a guided reading previews a real citation, adds one ordered map on request and reopens its draft', async ({
  page: p,
}) => {
  test.setTimeout(110_000)
  await p.setViewportSize({ width: 1280, height: 720 })
  await goToDesk(p)
  await jump(p, 't')
  await button(p, 'Read the passage').click()
  await expect(p.getByRole('region', { name: 'Reading area' })).toContainText('The ease of recognizing')
  await expect(p.getByText('Citation preview', { exact: true })).toBeVisible()
  await button(p, 'See linked main note').click()
  await expect(p.getByRole('article')).toContainText('Cover the diagram')
  await button(p, 'Settings').click()
  const before = (await downloadBackup(p)).data
  expect(before.boards?.some((b) => b.structure)).toBe(false)
  expect(before.books[0]).toMatchObject({ page: 4, fraction: 0 })
  await p.keyboard.press('Escape')
  await button(p, 'Add sample structure note').click()
  await expect(p.getByRole('heading', { name: sample })).toBeVisible()
  await expect(tip(p)).toContainText('Flow')
  await expect(button(p, 'Think')).toBeEnabled()
  const vertices = p.locator('.map-vertex')
  await expect(vertices).toHaveCount(6)
  for (const node of await vertices.all()) await expect(node).toBeInViewport({ ratio: 0.99 })
  await expect(button(p, 'Fit diagram')).toBeInViewport({ ratio: 0.99 })
  await p.keyboard.press('j')
  await p.keyboard.press('f')
  await expect(field(p, 'Your explanation')).toBeVisible()
  await expect(p.getByLabel('First idea')).toHaveValue('idea-0')
  await expect(tip(p)).toContainText('Studio')
  await p.keyboard.press('w')
  await expect(p.getByRole('region', { name: 'Map outline' }).locator('[aria-current]')).toContainText(
    'Retrieval practice',
  )
  await expect(tip(p)).toContainText('draft')
  await p.keyboard.press('w')
  await field(p, 'Your synthesis').fill(draft)
  await p.getByRole('navigation', { name: 'Study modes' }).getByRole('button', { name: 'Desk' }).click()
  await expect(tip(p)).toHaveCount(0)
  await expect(home(p)).toContainText(sample)
  await button(p, 'Continue Studio draft').click()
  await expect(field(p, 'Your synthesis')).toHaveValue(draft)
  await jump(p, 't')
  await expect(next(p)).toContainText(sample)
  await expect(button(p, 'Add sample structure note')).toHaveCount(0)
  await button(p, 'Continue in Studio').click()
  await expect(field(p, 'Your synthesis')).toHaveValue(draft)
  await button(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(data.boards?.filter((b) => b.structure)).toMatchObject([{ title: sample, draft }])
  expect(data.cards).toEqual(before.cards)
  expect(data.notes).toEqual(before.notes)
  expect(data.logs).toEqual([])
})

test('the compact Desk opens the capture inbox and keeps a hidden attempt blind in both entry points', async ({
  page: p,
}) => {
  await p.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
  await p.setViewportSize({ width: 320, height: 568 })
  await goToDesk(p)
  const fit = async () => {
    await expect
      .poll(() =>
        p
          .locator('main,.desk-thread,.path-tip,.next-study')
          .evaluateAll((items) => Math.max(...items.map((el) => el.scrollWidth - el.clientWidth))),
      )
      .toBeLessThanOrEqual(1)
  }
  await fit()
  await jump(p, 'j')
  await field(p, 'Fleeting thought').fill('Can I draw the missing arrow?')
  await field(p, 'Fleeting thought').press('Control+Enter')
  const inbox = home(p).getByRole('button', { name: /Inbox 1/ })
  await expect(inbox).toBeVisible()
  await fit()
  await inbox.click()
  await expect(p.getByRole('heading', { name: 'Inbox', exact: true })).toBeVisible()
  await jump(p, 't')
  await expect(button(p, 'Read the passage')).toBeVisible()
  await fit()
  await button(p, 'Read the passage').click()
  await expect(button(p, 'See linked main note')).toBeInViewport()
  await fit()
  await button(p, 'See linked main note').click()
  await expect(p.getByRole('article')).toContainText(first)
  await fit()
  await button(p, 'Add sample structure note').click()
  await expect(button(p, 'Think')).toBeEnabled()
  await fit()
  await button(p, 'Write').click()
  await button(p, 'Hide sources').click()
  await field(p, 'Your synthesis').fill(draft)
  await p.getByRole('navigation', { name: 'Study modes' }).getByRole('button', { name: 'Desk' }).click()
  await expect(home(p)).toContainText('Resume in Studio')
  await expect(home(p)).not.toContainText(first)
  await expect(home(p)).not.toContainText(draft)
  await expect(inbox).toBeVisible()
  await fit()
  await jump(p, 't')
  await expect(next(p)).toContainText('Writing from memory')
  await expect(next(p)).not.toContainText(first)
  await expect(next(p)).not.toContainText(draft)
  await expect(next(p)).not.toContainText('Open map')
  await fit()
  await button(p, 'Resume in Studio').click()
  await expect(button(p, 'Show sources')).toBeVisible()
  await expect(field(p, 'Your synthesis')).toHaveValue(draft)
  await expect(p.getByRole('region', { name: 'Map outline' })).toHaveCount(0)
})

test('the ordinary practice tile cannot disclose whether a selected note belongs to a hidden board', async ({
  page: p,
}) => {
  await p.goto('/#studio/sample-board')
  await button(p, 'Hide sources').click()
  await expect(button(p, 'Show sources')).toBeVisible()
  await button(p, 'Study guide').click()
  for (const id of ['idea-0', 'idea-2']) {
    await p.getByLabel('Starting main note').selectOption(id)
    await expect(button(p, 'Open Studio')).toHaveCount(0)
    await expect(button(p, 'Add to Studio')).toBeVisible()
    await expect(p.locator('.tour-studio')).not.toContainText('What makes a memory last?')
  }
  await button(p, 'Exit guide').click()
  await button(p, 'Import book').click()
  await expect(p.getByLabel('Import book file')).toBeAttached()
})
