import { expect, test, createNote } from './harness'

test('a path followed in reverse preserves the saved direction and reason after answering', async ({
  page,
}) => {
  await page.goto('/#atlas/idea-3')
  await expect(page.getByRole('heading', { name: 'Fluency and familiarity' })).toBeVisible()
  await page.keyboard.press('x')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Compare with').selectOption({ label: 'Retrieval practice' })
  const answer = dialog.getByLabel('Your connection')
  await answer.fill('A recall attempt can expose when a passage only feels easy to read.')
  const saved = dialog.getByRole('group', { name: 'Saved relationships' })
  await expect(saved).toHaveCount(0)
  await answer.press('Control+Enter')
  await expect(saved).toContainText('Retrieval practice can expose Fluency and familiarity')
  await expect(saved).toContainText('A familiar explanation may be hard to produce unaided.')
  await expect(dialog.locator('.comparison .lucide-arrow-right')).toHaveCount(0)
})

test('map card editor remains reachable on a landscape tablet with a short viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 940, height: 660 })
  await page.goto('/#atlas')
  await page.getByRole('button', { name: 'Diagram flashcard', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const action = dialog.getByRole('button', { name: 'Open flashcard editor' })
  await expect(action).toBeEnabled()
  await expect(action).toBeInViewport({ ratio: 1 })
  await dialog.getByRole('button', { name: 'Relationship', exact: true }).click()
  await expect(action).toBeInViewport({ ratio: 1 })
  await action.click()
  await expect(dialog.getByRole('textbox', { name: 'Front', exact: true })).toBeVisible()
})

test.describe('a narrow Atlas viewport', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 720 } })
  test('a note can be read with the bottom panel open and an explicit fit still gives the overview', async ({
    page,
  }) => {
    await page.goto('/#notes')
    const title = 'Local predictions'
    await createNote(page, title, 'Try **predicting** before [[Retrieval practice]].')
    await page.getByRole('button', { name: 'Show in Connections', exact: true }).tap()
    const selected = page.getByRole('button', { name: title, exact: true })
    await expect(selected).toBeInViewport({ ratio: 0.95 })
    await selected.tap()
    const panel = page.locator('.atlas-panel')
    await expect(panel.getByRole('heading', { name: title })).toBeVisible()
    await expect(panel.locator(':scope > p')).toHaveText('Try predicting before Retrieval practice.')
    const width = () => selected.evaluate((el) => el.getBoundingClientRect().width)
    await expect.poll(width).toBeGreaterThan(130)
    await expect(selected).toBeInViewport({ ratio: 0.95 })
    await page.getByRole('button', { name: 'Fit to view' }).tap()
    await expect.poll(width).toBeLessThan(90)
    await page.getByRole('button', { name: 'Close note panel' }).tap()
    await expect.poll(width).toBeGreaterThan(130)
  })
})
