import { expect, test, goToDesk } from './harness'
import { AxeBuilder } from '@axe-core/playwright'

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
  for (const name of ['Night', 'Moonlight', 'Day']) {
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

test('saved and linked dark palettes load before the app bundle', async ({ page }) => {
  await page.route('**/assets/index-*.js', (route) => route.abort())
  await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
  await page.goto('/')
  const root = page.locator('html')
  await expect(root).toHaveCSS('background-color', 'rgb(21, 29, 33)')
  await page.goto('/?theme=moonlight')
  await expect(root).toHaveCSS('background-color', 'rgb(16, 28, 45)')
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#101c2d')
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', '/moonlight.svg')
  await expect(page.locator('#root')).toBeEmpty()
})

test('Moonlight link applies once and retains the current route and subsequent choices', async ({
  page,
}) => {
  await page.goto('/?theme=moonlight&guide=1#desk')
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-appearance', 'moonlight')
  await expect(page).toHaveURL(/\?guide=1#desk$/)
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#101c2d')
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', '/moonlight.svg')
  await expect(page.locator('.brand-row img')).toHaveAttribute('src', '/moonlight.svg')
  const hero = page.locator('.hero')
  await expect(hero).toBeVisible()
  expect(await hero.evaluate((el) => getComputedStyle(el, '::before').backgroundImage)).toContain(
    'moonlight.webp',
  )
  await page.reload()
  await expect(root).toHaveAttribute('data-appearance', 'moonlight')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Settings').click()
  await expect(button('Moonlight')).toHaveAttribute('aria-pressed', 'true')
  await button('Day').click()
  await page.reload()
  await expect(root).toHaveAttribute('data-appearance', 'day')
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', '/sun.svg')
})

test('Moonlight can be chosen from the keyboard and a narrow settings view across tabs', async ({
  page,
  context,
}) => {
  await goToDesk(page)
  const other = await context.newPage()
  await other.goto('/#flow')
  await expect(other.locator('.flow')).toBeVisible()
  await page.keyboard.press('Control+k')
  const search = page.getByRole('textbox', { name: 'Search workspace' })
  await search.fill('Moonlight')
  await search.press('Enter')
  await expect(other.locator('html')).toHaveAttribute('data-appearance', 'moonlight')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'moonlight')
  await page.evaluate(() => {
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'lumen-appearance',
        newValue: 'night',
        storageArea: localStorage,
      }),
    )
  })
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'moonlight')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.setViewportSize({ width: 320, height: 620 })
  const appearance = page.getByRole('group', { name: 'Appearance' })
  for (const name of ['Night', 'System', 'Moonlight']) {
    const choice = appearance.getByRole('button', { name, exact: true })
    await choice.click()
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    expect(await choice.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await expect(other.locator('html')).toHaveAttribute(
      'data-appearance',
      name === 'System' ? 'day' : name.toLowerCase(),
    )
  }
  await other.close()
})

test('the empty Desk keeps readable actions and keyboard focus in every theme at phone width', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await goToDesk(page)
  await button('Settings').click()
  await button('Remove examples').click()
  await button('Remove examples').click()
  await expect(page.locator('.first-reading')).toBeVisible()
  for (const [name, scheme, palette] of [
    ['Day', 'light', 'day'],
    ['Night', 'light', 'night'],
    ['Moonlight', 'light', 'moonlight'],
    ['System', 'light', 'day'],
    ['System', 'dark', 'night'],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.setViewportSize({ width: 1280, height: 800 })
    await button('Settings').click()
    await button(name).click()
    await page.keyboard.press('Escape')
    await expect(page.locator('html')).toHaveAttribute('data-appearance', palette)
    await page.setViewportSize({ width: 320, height: 568 })
    await page.evaluate(async () => await document.fonts.ready)
    const library = button('View library')
    await expect(library).toHaveAccessibleDescription(/Flag a passage/)
    await library.focus()
    await page.keyboard.press('Tab')
    await expect(button('New main note')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(button('Create flashcard')).toBeFocused()
    // Reduced motion must not implicitly animate inherited color down the tree.
    const heading = page.locator('.first-actions h2')
    await expect(heading).toHaveCSS('transition-duration', '0s')
    const ink = await page.locator('html').evaluate((el) => getComputedStyle(el).color)
    expect(await heading.evaluate((el) => getComputedStyle(el).color)).toBe(ink)
    const boxes = page.locator('.first-actions, .first-reading')
    expect(
      await boxes.evaluateAll((rows) => rows.every((row) => row.scrollWidth <= row.clientWidth + 1)),
    ).toBe(true)
    if (name !== 'System') {
      const check = await new AxeBuilder({ page })
        .include('.first-actions')
        .include('.first-reading')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(check.violations).toEqual([])
    }
  }
})
