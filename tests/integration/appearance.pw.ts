import { expect, test, goToDesk } from './harness'

test('night appearance follows the system, persists and respects the reader’s own page choice', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await goToDesk(page)
  const theme = page.locator('html')
  await expect(theme).toHaveAttribute('data-appearance', 'day')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Settings').click()
  await button('System').click()
  await expect(theme).toHaveAttribute('data-appearance', 'night')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(theme).toHaveAttribute('data-appearance', 'day')
  await button('Night').click()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(theme).toHaveAttribute('data-appearance', 'night')
  const hero = page.locator('.hero')
  await expect(hero).toBeVisible()
  expect(await hero.evaluate((el) => getComputedStyle(el, '::before').backgroundImage)).toContain(
    'night.webp',
  )
  await page.getByRole('button', { name: /Living Systems/ }).click()
  await expect(page.locator('.reader')).toHaveAttribute('data-theme', 'night')
  await page.keyboard.press('a')
  await button('Sepia').click()
  await page.reload()
  await expect(page.locator('.reader')).toHaveAttribute('data-theme', 'sepia')
  await page.keyboard.press('Control+k')
  const search = page.getByRole('textbox', { name: 'Search workspace' })
  await search.fill('Switch to day mode')
  await search.press('Enter')
  await expect(theme).toHaveAttribute('data-appearance', 'day')
  await expect(page.locator('.reader')).toHaveAttribute('data-theme', 'sepia')
})
