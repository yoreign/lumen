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

test('text changes with the page background even in the first frame of a theme switch', async ({
  page,
}) => {
  await goToDesk(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  for (const name of ['Night', 'Day']) {
    const colors = await page
      .getByRole('button', { name, exact: true })
      .evaluate((choice: HTMLButtonElement) => {
        const brand = document.querySelector('.brand-row button')!
        const root = document.documentElement
        const old = getComputedStyle(brand).color
        choice.click()
        return { old, foreground: getComputedStyle(brand).color, target: getComputedStyle(root).color }
      })
    expect(colors.foreground).not.toBe(colors.old)
    expect(colors.foreground).toBe(colors.target)
  }
})
