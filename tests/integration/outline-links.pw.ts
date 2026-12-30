import type { Page } from '@playwright/test'
import { test, expect } from './harness'
import { downloadBackup } from './download'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const relation = (p: Page) => p.getByRole('group', { name: 'Note relationships' })
const answer =
  'A failed attempt tells me which part to check, guiding my next one. ' +
  'If I can recall the definition but cannot choose a matching example, I can compare two examples with the book open. ' +
  'On the next pass I can test that distinction with a fresh case and adjust my practice again.'

test('an authored link between non-adjacent steps follows Flow into Studio but stays out of blind writing', async ({
  page: p,
}) => {
  await p.goto('/#maps')
  await btn(p, 'Add sample structure note').click()
  await btn(p, 'Think').click()
  await p.getByLabel('First idea').selectOption('idea-0')
  await p.getByLabel('Second idea').selectOption('idea-5')
  await field(p, 'Your explanation').fill(answer)
  await btn(p, 'Compare notes').click()
  await btn(p, 'Link').click()
  await field(p, 'Relationship').fill('can initiate')
  await btn(p, 'Save link').click()
  await expect(p.getByRole('heading', { name: 'Link recorded' })).toBeVisible()
  await p.keyboard.press('w')
  await expect(relation(p)).toContainText('Connection · 2 → 3')
  await expect(relation(p)).toContainText('Retrieval practice can initiate Feedback loops')
  const disclosure = relation(p).locator('summary')
  await disclosure.press('Space')
  await expect(btn(p, 'Hide sources')).toBeVisible()
  await expect(relation(p).getByText(answer)).toBeVisible()
  const draft = field(p, 'Your synthesis')
  await expect(draft).toHaveValue('')
  await draft.fill('My independent transition.')
  await btn(p, 'Hide sources').click()
  await expect(relation(p)).toHaveCount(0)
  await expect(p.getByText(answer)).toHaveCount(0)
  await expect(draft).toHaveValue('')
  await btn(p, 'Show sources').click()
  await expect(relation(p)).toContainText(answer)
  await expect(draft).toHaveValue('My independent transition.')
  await btn(p, 'Edit in Maps').click()
  await expect(btn(p, 'Think')).toBeVisible()
  await p.keyboard.press('l')
  await p.getByLabel('Linked main note to explore').selectOption('idea-5')
  await btn(p, 'Write').click()
  await expect(relation(p)).toContainText(answer)
  await btn(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  const board = data.boards!.find((b) => b.id === 'sample-train')!
  expect(board.structure?.steps).toHaveLength(6)
  expect(board.structure?.steps[1].reason).not.toContain(answer)
  expect(board.items).toHaveLength(0)
  expect(board.draft).toBe('My independent transition.')
  expect(data.cards).toHaveLength(12)
})

for (const [width, height] of [
  [1366, 768],
  [360, 740],
]) {
  test(
    'Studio brings the selected thought into view with its title at ' + width + 'px',
    async ({ page: p }) => {
      await p.setViewportSize({ width, height })
      await p.goto('/#maps')
      await btn(p, 'Add sample structure note').click()
      await expect(btn(p, 'Think')).toBeVisible()
      await p.keyboard.press('k')
      await expect(
        p.getByRole('complementary', { name: 'Selected step' }).getByRole('heading'),
      ).toHaveText('The spacing effect')
      await p.keyboard.press('w')
      const outline = p.getByRole('region', { name: 'Map outline' })
      const title = outline.locator('[aria-current="step"]')
      const claim = outline.locator('.studio-step-detail .studio-snippet')
      await expect(title).toContainText('The spacing effect')
      await expect(claim).toBeInViewport({ ratio: 0.95 })
      await expect(title).toBeInViewport({ ratio: 0.95 })
      await title.click()
      await expect(claim).toHaveCount(0)
      await title.click()
      await expect(claim).toBeInViewport({ ratio: 0.95 })
      await p.keyboard.press('k')
      await expect(title).toContainText('Delays in a system')
      await expect(title).toBeInViewport({ ratio: 0.95 })
    },
  )
}

test('Studio keeps a backlink in the original direction at phone width', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 660 })
  await p.goto('/#maps')
  await btn(p, 'Add sample structure note').click()
  await btn(p, 'Think').waitFor()
  await btn(p, 'Write').click()
  await expect(relation(p)).toContainText('Connection · 2 → 1')
  await expect(relation(p)).toContainText('Retrieval practice can expose Fluency and familiarity')
  await expect(relation(p)).toContainText('A familiar explanation may be hard to produce unaided.')
  expect(await relation(p).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await btn(p, 'Edit in Maps').click()
  await btn(p, 'Think').waitFor()
  await p.keyboard.press('j')
  await p.keyboard.press('l')
  await p.getByLabel('Linked main note to explore').selectOption('idea-1')
  await p.getByRole('group', { name: 'Map outline' }).locator('[aria-current]').click()
  await btn(p, 'Write').click()
  await expect(relation(p)).toContainText('Connection · 2 → 4')
  await expect(relation(p)).toContainText('Retrieval practice pairs with The spacing effect')
})
