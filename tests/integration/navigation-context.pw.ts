import { expect, goToDesk, test } from './harness'

test('an open note keeps its enclosing tag through history, reload and changes of workspace', async ({
  page,
}) => {
  await goToDesk(page)
  const rail = page.getByRole('complementary', { name: 'Sidebar' })
  const tag = rail.getByRole('button', { name: /^memory/ })
  const note = page.getByRole('article').getByRole('heading', { name: 'Retrieval practice' })
  await tag.click()
  await page
    .locator('.notes-list')
    .getByRole('button', { name: /^Retrieval practice/ })
    .click()
  await expect(note).toBeVisible()
  await expect(tag).toHaveAttribute('aria-current', 'page')
  await rail.getByRole('button', { name: 'Library', exact: true }).click()
  await page.goBack()
  await expect(note).toBeVisible()
  await expect(page.getByRole('heading', { name: 'memory', exact: true })).toBeVisible()
  await expect(tag).toHaveAttribute('aria-current', 'page')
  await page.reload()
  await expect(note).toBeVisible()
  await expect(tag).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expect(rail.locator('[aria-current="page"]')).toHaveAccessibleName('All notes')
  await expect(page).toHaveTitle('memory · Lumen')
  await page.getByRole('button', { name: 'Expand sidebar' }).click()
  await expect(tag).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: 'Clear tag' }).click()
  await expect(tag).not.toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'All notes', exact: true })).toBeVisible()
  await page.goBack()
  await expect(tag).toHaveAttribute('aria-current', 'page')
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'All notes', exact: true })).toBeVisible()
})

test('one workspace selection follows navigation and survives a compact sidebar and reload', async ({
  page,
}) => {
  await goToDesk(page)
  const rail = page.getByRole('navigation', { name: 'Workspace' })
  const selected = rail.locator('[aria-current="page"]')
  await expect(page.getByRole('banner').getByRole('navigation')).toHaveCount(0)
  for (const name of [
    'Desk',
    'Library',
    'Main notes',
    'All notes',
    'Connections',
    'Maps',
    'Flow',
    'Studio',
  ]) {
    await rail.getByRole('button', { name, exact: true }).click()
    await expect(selected).toHaveCount(1)
    await expect(selected).toHaveAccessibleName(name)
    await expect(page).toHaveTitle(name + ' · Lumen')
  }
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await page.reload()
  await expect(selected).toHaveAccessibleName('Studio')
  await rail.getByRole('button', { name: 'Library' }).click()
  await expect(selected).toHaveAccessibleName('Library')
  await page.getByRole('button', { name: 'Expand sidebar' }).click()
  await expect(rail.getByRole('button', { name: 'Library' })).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Search workspace' })).toBeVisible()
})

test('mobile navigation can be dismissed, does not leak keys and leaves the same destination selected', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await goToDesk(page)
  const toggle = page.getByRole('button', { name: 'Toggle sidebar' })
  const menu = page.getByRole('dialog', { name: 'Navigation' })
  await toggle.click()
  await expect(menu.getByRole('button', { name: 'Close navigation' })).toBeFocused()
  await page.keyboard.press('g')
  await page.keyboard.press('r')
  await expect(menu).toBeVisible()
  await menu.getByRole('button', { name: 'Desk' }).click()
  await expect(toggle).toBeVisible()
  await toggle.click()
  await menu.getByRole('button', { name: 'Maps', exact: true }).click()
  await expect(page).toHaveTitle('Maps · Lumen')
  await toggle.click()
  await expect(menu.locator('[aria-current="page"]')).toHaveAccessibleName('Maps')
  await expect(menu.locator('[aria-current="page"]')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
  await toggle.click()
  await menu.getByRole('button', { name: 'Close navigation' }).click()
  await expect(toggle).toBeFocused()
  await toggle.click()
  await page.mouse.click(317, 350)
  await expect(toggle).toBeFocused()
  await expect(page).toHaveTitle('Maps · Lumen')
})

test('a keyboard visit from compact navigation or the phone drawer puts Tab inside the destination', async ({
  page,
}) => {
  await goToDesk(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Collapse sidebar').press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const library = button('Library')
  await expect(library).toBeFocused()
  const label = library.locator('.rail-label')
  await expect(label).toBeInViewport({ ratio: 1 })
  expect((await label.boundingBox())!.width).toBeGreaterThan(35)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main', { name: 'Library' })).toBeFocused()
  await expect(button('New shelf')).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(button('New shelf')).toBeFocused()
  await page.setViewportSize({ width: 375, height: 660 })
  await button('Toggle sidebar').press('Enter')
  await button('Main notes').press('Space')
  await expect(page.getByRole('main', { name: 'Main notes' })).toBeFocused()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Main notes', exact: true })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.locator('main :focus')).toHaveCount(1)
})

test('phone creation controls stay labeled and flashcard actions fit the smallest screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#library')
  await expect(page.getByRole('banner').getByText('New', { exact: true })).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('New shelf', { exact: true })).toBeInViewport({ ratio: 1 })
  const check = async () => {
    await page.evaluate(() => document.fonts.ready)
    for (const area of ['.app-top', 'main', '.page-head', '.page-head > .row']) {
      const overflow = await page.locator(area).evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(overflow, area).toBeLessThanOrEqual(1)
    }
  }
  await check()
  await page.getByRole('button', { name: 'Toggle sidebar' }).click()
  await page.getByRole('button', { name: /^Flashcards/ }).click()
  await expect(page.getByRole('button', { name: /Review now/ })).toBeInViewport({ ratio: 1 })
  await check()
})
