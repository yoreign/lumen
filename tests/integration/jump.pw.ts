import { AxeBuilder } from '@axe-core/playwright'
import { expect, goToDesk, test } from './harness'

test('a first cold search captures every character before the editors are available', async ({
  page,
}) => {
  let unblock!: () => void
  const delayed = new Promise<void>((resolve) => {
    unblock = resolve
  })
  await page.route(/\/assets\/Dialogs-[\w-]+\.js$/, async (route) => {
    await delayed
    await route.continue()
  })
  try {
    await goToDesk(page)
    await page.keyboard.press('Control+k')
    await page.keyboard.type('working')
    const search = page.getByRole('textbox', { name: 'Search workspace' })
    await expect(search).toHaveValue('working')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Working memory', exact: true })).toBeVisible()
    await page.keyboard.press('?')
    await page.keyboard.type('bookmark')
    await expect(page.getByRole('textbox', { name: 'Find a shortcut' })).toHaveValue('bookmark')
    await expect(page.getByRole('dialog').getByText('Jump to bookmark')).toBeVisible()
  } finally {
    unblock()
  }
})

test('Go to stays available for slow chords and does not leak keys into a review', async ({ page }) => {
  await goToDesk(page)
  await page.keyboard.press('Space')
  const review = page.getByRole('region', { name: 'Review', exact: true })
  const heading = review.getByRole('heading').first()
  await expect(heading).toBeVisible()
  const question = await heading.innerText()
  await page.keyboard.press('Space')
  const grade = review.getByRole('button', { name: /Good/ })
  await expect(grade).toBeVisible()
  const jump = page.getByRole('dialog', { name: 'Go to', exact: false })
  await page.keyboard.press('g')
  await expect(jump).toBeVisible()
  await page.keyboard.press('4')
  await expect(jump).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(jump).not.toBeVisible()
  await expect(heading).toHaveText(question)
  await expect(grade).toBeVisible()
  await page.keyboard.press('g')
  await page.keyboard.press('?')
  const help = page.getByRole('dialog')
  await expect(help.getByRole('button', { name: 'Review', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(help.getByText('Again, Hard, Good, Easy')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(heading).toHaveText(question)
  await page.keyboard.press('g')
  await expect(jump).toBeVisible()
  // A user may take as long as needed to read the choices.
  await page.evaluate(() => {
    const now = Date.now()
    Date.now = () => now + 60_000
  })
  await page.keyboard.press('d')
  await expect(page.getByRole('heading', { name: '12 flashcards to review' })).toBeVisible()
})

test('go to and contextual help are accessible by keyboard at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await goToDesk(page)
  await page.keyboard.press('g')
  const dialog = page.getByRole('dialog')
  const check = async () => {
    // The chord intentionally reveals the picker after a brief delay. Measure
    // contrast once it is visible, rather than halfway through fading in.
    const size = await dialog.evaluate(async (el) => {
      await Promise.allSettled(el.getAnimations().map((a) => a.finished))
      return [el.scrollWidth, el.clientWidth]
    })
    expect(size[0]).toBeLessThanOrEqual(size[1] + 1)
    const issues = await new AxeBuilder({ page })
      .include('dialog')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(issues.violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary])).toEqual(
      [],
    )
  }
  await expect(dialog).toBeVisible()
  await check()
  await dialog.getByRole('button', { name: /Connections/ }).click()
  await expect(page).toHaveURL(/#atlas$/)
  await page.keyboard.press('?')
  await expect(dialog.getByText('Follow connected ideas')).toBeVisible()
  await dialog.getByRole('button', { name: 'All shortcuts' }).click()
  await check()
  const input = dialog.getByLabel('Find a shortcut')
  await input.fill('highlight')
  const highlight = dialog
    .locator('.between')
    .filter({ hasText: 'Highlight and save a reference entry' })
  await expect(highlight).toBeVisible()
  await expect(highlight.locator('kbd')).toHaveText('Shift + H')
  await input.fill('asdsdds')
  await expect(dialog.getByText(/No match/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Clear shortcut search' }).click()
  await expect(dialog.getByText('Follow connected ideas')).toBeVisible()
})

test('a chosen start leaves deep links alone and resumes an original note after a citation', async ({
  page,
  context,
}) => {
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  const option = page.getByLabel('Open Lumen to')
  await goToDesk(page)
  await settings.click()
  await option.selectOption('atlas')
  await expect(option).toHaveValue('atlas')
  await page.keyboard.press('Escape')
  const second = await context.newPage()
  await second.goto('/')
  await expect(second).toHaveTitle('Connections · Lumen')
  await second.goto('/#library')
  await expect(second).toHaveTitle('Library · Lumen')
  await second.goBack()
  await expect(second).toHaveTitle('Connections · Lumen')
  await second.close()
  await settings.click()
  await option.selectOption('resume')
  await page.keyboard.press('Escape')
  await page.goto('/#notes/idea-0')
  await expect(page.getByRole('heading', { name: 'Retrieval practice' })).toBeVisible()
  await page
    .getByRole('article')
    .getByRole('button', { name: /The Art of Memory/ })
    .first()
    .click()
  await expect(page.getByRole('region', { name: 'Reading area' })).toBeVisible()
  const third = await context.newPage()
  await third.goto('/')
  await expect(third.getByRole('heading', { name: 'Retrieval practice' })).toBeVisible()
  await third.close()
  await page.keyboard.press('g')
  await page.keyboard.press('l')
  await page.locator('#book-guide-1').click()
  await expect(page.getByRole('region', { name: 'Reading area' })).toBeVisible()
  const fourth = await context.newPage()
  await fourth.goto('/')
  await expect(fourth.getByRole('region', { name: 'Reading area' })).toBeVisible()
  await expect(fourth.getByText('Living Systems', { exact: true }).first()).toBeVisible()
})
