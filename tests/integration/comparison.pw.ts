import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { demo } from '../../src/lab/lessons'
import { reading } from '../../src/lab/model'
import { dueAt, parts } from '../../src/lab/records'
import { expect, goToDesk, test } from './harness'
import { downloadBackup } from './download'

const title = (p: Page) => p.locator('main h1')
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const input = (p: Page, key: string) => p.locator('textarea[data-response="' + key + '"]')
const target = (p: Page) => p.locator('.lab-controls .primary')
const open = (p: Page) => p.keyboard.press('g').then(() => p.keyboard.press('p'))
async function enter(p: Page, heading: string) {
  await p.keyboard.press('Control+Enter')
  await expect(title(p)).toHaveText(heading)
}
async function study(p: Page) {
  await btn(p, 'Begin reading').click()
  await input(p, 'first').fill('One idea about the system')
  await input(p, 'second').fill('A limitation or a second step')
  await input(p, 'bridge').fill('The second idea constrains the first')
  await p.getByLabel('I already knew this material').check()
  await target(p).click()
  await expect(title(p)).toHaveText('Set up your practice')
  for (const text of await p.locator('main textarea').all()) await text.fill('What is the limit?')
  await target(p).click()
  await expect(title(p)).toHaveText('Try from memory')
  await expect(p.getByRole('region', { name: 'Original reading' })).toHaveCount(0)
  for (const text of await p.locator('main textarea').all()) await text.fill('I recall one constraint')
  await target(p).click()
  await expect(title(p)).toHaveText('Check the reading')
  await input(p, 'adjust').fill('Check the boundary case')
  await enter(p, 'Give it time')
}
async function fits(p: Page) {
  await p.evaluate(() => document.fonts.ready)
  expect(
    await p
      .locator(
        'main, .comparison, .lab-reading, .lab-report, .lab-controls, .lab-writing, .lab-transfer, .lab-picker button',
      )
      .evaluateAll((els) =>
        els.filter((el) => el.scrollWidth > el.clientWidth + 2).map((el) => el.className),
      ),
  ).toEqual([])
}
async function checkAxe(page: Page, forView: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect
    .soft(
      violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({
          rule: v.id,
          examples: v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
        })),
      forView,
    )
    .toEqual([])
}

test('a phone sample survives a refresh, hides the key until both attempts, and leaves the library and schedule untouched', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/#tour')
  await btn(page, 'Compare over two weeks').click()
  await expect(title(page)).toHaveText('What stays with you?')
  await fits(page)
  await btn(page, 'Try a sample').click()
  const picker = page.getByRole('group', { name: 'Choose a study routine' })
  const connections = picker.getByRole('button', { name: 'Connections' })
  await picker.getByRole('button', { name: 'Desk' }).press('Tab')
  await expect(connections).toBeFocused()
  await page.keyboard.press('Space')
  await expect(connections).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { name: 'Connections exercise' })).toBeVisible()
  await fits(page)
  expect(
    await connections.evaluate((el) => {
      const text = document.createRange()
      text.selectNodeContents(el)
      return text.getClientRects().length
    }),
  ).toBe(1)
  await btn(page, 'Begin reading').click()
  await expect(page.getByText(demo.title)).toBeVisible()
  await input(page, 'first').fill('Count the spaces between markers.')
  await enter(page, 'Read and connect')
  await expect(input(page, 'second')).toBeFocused()
  await expect(page.getByRole('alert')).toContainText('each prompt')
  await page.reload()
  await expect(input(page, 'first')).toHaveValue('Count the spaces between markers.')
  await expect(page.locator('main header')).toContainText('Sample · Connections')
  await input(page, 'second').fill('A loop has an extra space.')
  await input(page, 'bridge').fill('The final interval returns to the first marker.')
  await enter(page, 'Set up your practice')
  await fits(page)
  await enter(page, 'Try from memory')
  await expect(page.getByText('A loop has an extra space.')).toHaveCount(0)
  await expect(page.getByText('Idea hidden')).toBeVisible()
  await fits(page)
  await input(page, 'tryFirst').fill('There is one extra gap on a loop.')
  const skip = page.getByRole('button', { name: /I don’t recall/ })
  await skip.focus()
  await page.keyboard.press('Enter')
  await expect(input(page, 'trySecond')).toBeFocused()
  await enter(page, 'Check the reading')
  await enter(page, 'Ready for your check')
  await enter(page, 'What stayed with you?')
  await expect(page.getByText(demo.question)).toHaveCount(0)
  await expect(page.getByText(demo.answer)).toHaveCount(0)
  for (const key of ['fact', 'explanation', 'connection'])
    await input(page, key).fill('A delayed response.')
  await enter(page, 'Apply the idea')
  await expect(page.getByText(demo.question)).toBeVisible()
  await expect(page.getByText(demo.answer)).toHaveCount(0)
  await input(page, 'application').fill('Six on the loop, seven on the line.')
  await enter(page, 'How did you do?')
  await fits(page)
  await expect(page.getByText(demo.answer)).toBeVisible()
  await expect(input(page, 'application')).toHaveCount(0)
  await enter(page, 'How did you do?')
  await expect(page.getByRole('alert')).toContainText('rating')
  for (const part of parts)
    await page
      .locator('[data-part="' + part + '"]')
      .getByText('Partial')
      .click()
  await target(page).click()
  await expect(title(page)).toHaveText('Your self-check')
  await expect(btn(page, 'Save to library')).toHaveCount(0)
  await fits(page)
  await page.reload()
  await expect(title(page)).toHaveText('Your self-check')
  await btn(page, 'Restart sample').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Restart sample' }).click()
  await expect(title(page)).toHaveText('Before you begin')
  await page.keyboard.press('Escape')
  await expect(title(page)).toHaveText('What stays with you?')
  await page.setViewportSize({ width: 1200, height: 850 })
  await btn(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.comparison).toBeUndefined()
  expect(data.cards).toHaveLength(12)
  expect(data.notes).toHaveLength(15)
  expect(data.logs).toHaveLength(0)
})

test('a delayed check survives backup and a fresh profile, then saves two linked main notes and one optional flashcard', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000)
  const start = new Date('2026-03-07T13:35:00.000Z')
  await page.clock.setFixedTime(start)
  await goToDesk(page)
  await open(page)
  await btn(page, 'Start comparison').click()
  await study(page)
  await expect(btn(page, 'Start check')).toHaveCount(0)
  await btn(page, 'Settings').click()
  const waiting = await downloadBackup(page)
  expect(waiting.file.buffer.subarray(0, 8).toString()).toBe('LUMEN-9\n')
  const first = waiting.data.comparison!.trials[0]
  expect(first.stage).toBe('rest')
  const lesson = reading(first)
  const fresh = await browser.newContext({
    baseURL,
    timezoneId: 'America/New_York',
    viewport: { width: 1100, height: 850 },
  })
  try {
    const p = await fresh.newPage()
    const errors: string[] = []
    p.on('pageerror', (err) => errors.push(err.message))
    await p.clock.setFixedTime(new Date(dueAt(first) - 1))
    await goToDesk(p)
    await btn(p, 'Settings').click()
    await p.getByLabel('Backup file').setInputFiles(waiting.file)
    await expect(p.getByRole('dialog')).toContainText('restores the saved study comparison')
    await btn(p, 'Restore backup').click()
    await expect(p.getByText('Backup loaded', { exact: true })).toBeVisible()
    await open(p)
    await expect(p.getByText('Waiting', { exact: true })).toBeVisible()
    await expect(p.locator('main')).not.toContainText(lesson.title)
    await p.getByText('Waiting', { exact: true }).click()
    await expect(btn(p, 'Start check')).toHaveCount(0)
    await p.clock.setFixedTime(new Date(dueAt(first)))
    await p.reload()
    await expect(p.getByTitle('Comparison checks available')).toHaveText('1')
    await btn(p, 'Start check').click()
    await expect(title(p)).toHaveText('What stayed with you?')
    await input(p, 'fact').fill('Keep my draft when I switch pages.')
    await p.keyboard.press('Escape')
    await expect(title(p)).toHaveText('What stayed with you?')
    await p.keyboard.press('Escape')
    await p.getByText('Continue check', { exact: true }).click()
    await expect(input(p, 'fact')).toHaveValue('Keep my draft when I switch pages.')
    await input(p, 'explanation').fill('An explanation')
    await input(p, 'connection').fill('A connection')
    await expect(p.getByText(lesson.question)).toHaveCount(0)
    await enter(p, 'Apply the idea')
    await expect(p.getByText(lesson.question)).toBeVisible()
    await input(p, 'application').fill('My uncorrected attempt')
    await expect(p.getByText(lesson.answer)).toHaveCount(0)
    await enter(p, 'How did you do?')
    await expect(p.getByText(lesson.answer)).toBeVisible()
    for (const part of parts)
      await p
        .locator('[data-part="' + part + '"]')
        .getByText('Partial')
        .click()
    await p.getByLabel('I saw the material again', { exact: false }).check()
    await input(p, 'revision').fill('Include the missing step next time.')
    await enter(p, 'Your self-check')
    await btn(p, 'Settings').click()
    const complete = await downloadBackup(p)
    expect(complete.data.comparison?.trials[0]).toMatchObject({
      stage: 'result',
      familiar: true,
      exposed: true,
    })
    expect(complete.data.cards).toHaveLength(12)
    expect(complete.data.notes).toHaveLength(15)
    await p.keyboard.press('Escape')
    await p.setViewportSize({ width: 320, height: 725 })
    await expect(p.getByRole('heading', { name: 'Keep two linked main notes' })).toBeVisible()
    const create = p.getByRole('checkbox', { name: 'Add a flashcard to the Applications deck' })
    await expect(create).not.toBeChecked()
    await fits(p)
    await create.press('Space')
    await expect(create).toBeChecked()
    await p.keyboard.press('Tab')
    await expect(btn(p, 'Save to library')).toBeFocused()
    await p.keyboard.press('Enter')
    await expect(p.getByText('Two main notes and one flashcard saved', { exact: true })).toBeVisible()
    await p.reload()
    await expect(btn(p, 'Save to library')).toHaveCount(0)
    await expect(btn(p, 'Open main note')).toBeVisible()
    await fits(p)
    await btn(p, 'Open main note').click()
    await expect(
      p.getByRole('heading', { name: lesson.title + ' · Application', exact: true }),
    ).toBeVisible()
    await open(p)
    await expect(p.getByText('48 h 0 min *')).toBeVisible()
    await fits(p)
    await btn(p, 'Delete comparison').click()
    await p.getByRole('dialog').getByRole('button', { name: 'Delete comparison' }).click()
    await expect(title(p)).toHaveText('What stays with you?')
    await p.setViewportSize({ width: 1100, height: 850 })
    await btn(p, 'Settings').click()
    const { data } = await downloadBackup(p)
    expect(data.comparison).toBeUndefined()
    expect(data.notes).toHaveLength(17)
    expect(data.cards).toHaveLength(13)
    expect(data.logs).toHaveLength(0)
    const note = data.notes.find((n) => n.title === lesson.title + ' · Application')!
    const source = data.notes.find((n) => n.title === lesson.title)!
    expect(note.role ?? 'main').toBe('main')
    expect(source.role ?? 'main').toBe('main')
    expect(note.address).toBeTruthy()
    expect(source.address).toBeTruthy()
    expect(note.links).toEqual([source.id])
    expect(note.body).toContain('Include the missing step next time.')
    expect(note.body).toContain('My uncorrected attempt')
    expect(data.cards.find((c) => c.noteId === note.id)).toMatchObject({
      deck: 'Applications',
      back: lesson.answer,
      front: lesson.question,
    })
    expect(errors).toEqual([])
  } finally {
    await fresh.close()
  }
})

for (const theme of ['day', 'night']) {
  test('accessible comparison controls and readings in ' + theme, async ({ page }) => {
    test.setTimeout(120_000)
    await goToDesk(page)
    if (theme === 'night') {
      await btn(page, 'Settings').click()
      await btn(page, 'Night').click()
      await page.keyboard.press('Escape')
    }
    await open(page)
    await expect(title(page)).toHaveText('What stays with you?')
    await checkAxe(page, 'Welcome')
    await btn(page, 'Try a sample').click()
    await page.getByRole('group', { name: 'Choose a study routine' }).getByText('Studio').click()
    await checkAxe(page, 'Choose activity')
    await btn(page, 'Begin reading').click()
    await expect(input(page, 'first')).toBeVisible()
    await checkAxe(page, 'Reading and responses')
  })
}
