import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { lessons, type MiniLesson } from '../../src/lab/lessons'
import { withBlockedWrite } from './blocked'
import { test, expect, goToDesk } from './harness'

test.use({ locale: 'en-US', timezoneId: 'UTC' })

const minute = 60_000
const hour = 60 * minute
const day = 24 * hour
const monday = Date.UTC(2026, 5, 1, 8)
const missed = 'I don’t recall.'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, key: string) => p.locator('main textarea[data-response="' + key + '"]')
const heading = (p: Page) => p.locator('main h1')
const rows = (p: Page) => p.locator('.lab-queue button')
const badge = (p: Page) => p.getByTitle('Comparison checks available')
const reading = (p: Page) => p.getByRole('region', { name: 'Original reading' })
const journal = async (p: Page) => {
  const pending = p.waitForEvent('download')
  await btn(p, 'Export results').click()
  const file = await pending
  expect(file.suggestedFilename()).toBe('Lumen-study-comparison.md')
  return readFile(await file.path(), 'utf8')
}
async function next(p: Page, name: string) {
  await p.keyboard.press('Control+Enter')
  await expect(heading(p)).toHaveText(name)
  await expect(heading(p)).toBeFocused()
}
async function skip(p: Page, key: string) {
  const input = field(p, key)
  await input.press('Tab')
  await expect(p.locator('button:focus')).toHaveText('I don’t recall')
  await p.keyboard.press('Enter')
  await expect(input).toHaveValue(missed)
  await expect(input).toBeFocused()
}

async function start(p: Page) {
  await goToDesk(p)
  await p.keyboard.press('g')
  await p.keyboard.press('p')
  await btn(p, 'Start comparison').click()
  await expect(heading(p)).toHaveText('Before you begin')
}

// A running clock verifies the timer on an open waiting screen. The longer
// journey uses fixed times so reloads and slow CI do not change expected delays.
test('a waiting check opens after 48 hours without navigation, even after skipping practice by keyboard', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(monday) })
  await start(page)
  await next(page, 'Read and connect')
  for (const key of ['first', 'second', 'bridge']) await field(page, key).fill(key)
  await next(page, 'Set up your practice')
  for (const prompt of await page.locator('main textarea').all()) await prompt.fill('Why?')
  await next(page, 'Try from memory')
  await skip(page, 'tryFirst')
  if (await field(page, 'trySecond').count()) await skip(page, 'trySecond')
  await next(page, 'Check the reading')
  await next(page, 'Give it time')
  await page.clock.fastForward(48 * hour - minute)
  await expect(btn(page, 'Start check')).toHaveCount(0)
  await expect(badge(page)).toHaveCount(0)
  await page.clock.fastForward(minute + 16_000)
  await expect(heading(page)).toHaveText('Ready for your check')
  await expect(badge(page)).toHaveText('1')
  await next(page, 'What stayed with you?')
})

const stamp = (time: number) =>
  new Date(time).toLocaleString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
type Visit = { lesson: MiniLesson; mode: string; studied: number; minutes: number }
const parts = ['Key fact', 'Explanation', 'Connection', 'New problem']
const marks = ['Yes', 'Partial', 'Missed']

test('two weeks with all eight shuffled readings, interruptions, delayed checks and a complete Markdown journal', async ({
  page,
}) => {
  // Sixteen visits with multiple reloads and two downloads in one browser profile.
  test.setTimeout(240_000)
  const move = (time: number) => page.clock.setFixedTime(new Date(time))
  const row = (i: number) => rows(page).nth(i)
  const answer = (key: string) => field(page, key)
  const press = (key: string) => page.keyboard.press(key)
  const overview = async () => expect(heading(page)).toHaveText('Two weeks of study')
  const history = page.getByRole('region', { name: 'Completed checks' })
  const visits: Visit[] = []
  const completed = new Map<number, string[]>()
  const dialog = page.getByRole('dialog')
  const saved = page.locator('main').getByText('Saved locally', { exact: true })
  async function libraryCounts() {
    await btn(page, 'Settings').click()
    const counts = await dialog
      .getByText(/^\d+ books? · \d+ notes? · \d+ flashcards? · \d+ reviews?$/)
      .innerText()
    await press('Escape')
    await expect(dialog).toHaveCount(0)
    return counts
  }

  await move(monday)
  await start(page)
  await expect(saved).toBeVisible()
  await press('Escape')
  await overview()
  const before = await libraryCounts()
  expect(before).toBe('3 books · 15 notes · 12 flashcards · 0 reviews')
  await expect(rows(page)).toHaveCount(8)
  await expect(row(0)).toContainText('Start reading')
  await expect(rows(page).and(page.locator(':disabled'))).toHaveCount(7)
  const modes = await rows(page).locator('strong').allTextContents()
  expect(modes.slice(0, 4).sort()).toEqual(['Connections', 'Desk', 'Flow', 'Studio'])
  expect(modes.slice(4)).toEqual(modes.slice(0, 4).reverse())
  await page.goto('/#compare/8')
  await overview()
  await expect(row(7)).toBeDisabled()

  async function read(i: number, startTime: number, minutes: number) {
    const mode = modes[i]
    await move(startTime)
    if (i % 2 === 0) await page.reload()
    else {
      await press('Escape')
      await btn(page, 'Your comparison').click()
    }
    await expect(row(i)).toContainText('Start reading')
    await row(i).press('Enter')
    await expect(page.locator('main header')).toContainText('Reading ' + (i + 1) + ' of 8 · ' + mode)
    await next(page, 'Read and connect')
    const title = await reading(page).getByRole('heading').innerText()
    const lesson = lessons.find((item) => item.title === title)!
    expect(lesson).toBeDefined()
    await expect(reading(page).locator('p')).toHaveText(lesson.body.split('\n\n'))
    const { fact, explanation, connection } = lesson.rubric
    await answer('first').fill(fact)
    if (i === 0) {
      await answer('second').fill('  ')
      await press('Control+Enter')
      await expect(page.getByRole('alert')).toContainText('Answer each prompt')
      await expect(answer('second')).toBeFocused()
      await press('Escape')
      await expect(answer('second')).not.toBeFocused()
      await expect(saved).toBeVisible()
      await press('Escape')
      await overview()
      await expect(row(0)).toContainText('Resume')
      await page.reload()
      await row(0).click()
      await expect(answer('first')).toHaveValue(fact)
      await expect(answer('second')).toHaveValue('  ')
    }
    await answer('second').fill(explanation)
    await answer('bridge').fill(connection)
    if (i % 2 === 1) await page.getByRole('checkbox', { name: /already knew/ }).check()
    await move(startTime + 3 * minute)
    await next(page, 'Set up your practice')
    await expect(reading(page)).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Linked ideas' })).toContainText(connection)
    if (mode === 'Desk') {
      await answer('prompt').fill('Which fact matters here?')
      await answer('another').fill('Why does it matter?')
    }
    if (mode === 'Studio') {
      await page.getByRole('combobox').selectOption('second')
      await answer('prompt').fill('What follows, and what changes it?')
    }
    await next(page, 'Try from memory')
    await expect(page.locator('main')).not.toContainText(explanation)
    await expect(page.locator('main')).not.toContainText(connection)
    if (mode === 'Connections') {
      await expect(page.locator('main')).toContainText(fact)
      await expect(page.locator('main')).toContainText('Link hidden')
    } else await expect(page.locator('main')).not.toContainText(fact)
    await answer('tryFirst').fill('My practice ' + i)
    if (i === 3) {
      await expect(saved).toBeVisible()
      await page.reload()
      await expect(answer('tryFirst')).toHaveValue('My practice ' + i)
    }
    if (mode !== 'Studio') await skip(page, 'trySecond')
    await move(startTime + (minutes - 1) * minute)
    await next(page, 'Check the reading')
    await expect(reading(page)).toBeVisible()
    if (mode === 'Studio')
      await expect(page.locator('main')).toContainText('Supporting idea · ' + explanation)
    if (i % 2 === 0) await answer('adjust').fill('Correction before the wait ' + i)
    const studied = startTime + minutes * minute
    await move(studied)
    await next(page, 'Give it time')
    await expect(reading(page)).toHaveCount(0)
    await expect(page.locator('main')).not.toContainText(lesson.question)
    await expect(saved).toBeVisible()
    await btn(page, 'Back to comparison').click()
    await overview()
    await expect(row(i)).toContainText('Waiting')
    visits.push({ lesson, mode, studied, minutes })
  }

  async function assess(i: number, when: number, due = 1) {
    const { lesson, mode, studied, minutes } = visits[i]
    await move(when)
    await overview()
    await press('Escape')
    await expect(heading(page)).toHaveText('Study guide')
    await expect(badge(page)).toHaveText(String(due))
    await btn(page, due === 1 ? '1 check available' : due + ' checks available').click()
    await overview()
    await expect(row(i)).toContainText('Take check')
    await row(i).click()
    await expect(heading(page)).toHaveText('Ready for your check')
    await next(page, 'What stayed with you?')
    await expect(page.locator('main')).not.toContainText(lesson.question)
    await expect(reading(page)).toHaveCount(0)
    const responses = [
      'Fact ' + i,
      'Reason ' + i,
      'Relationship ' + i,
      'Solution ' + i + '\nStep two × 2',
    ]
    const ratings = parts.map((_, j) => marks[(i + j) % 3])
    await answer('fact').fill(responses[0])
    if (due === 2) {
      // Choose the later check first. Returning from Desk should put the
      // unfinished check ahead of the earlier one without losing either.
      await press('Escape')
      await press('g')
      await press('d')
      await expect(heading(page)).toHaveText('Desk')
      await press('g')
      await press('p')
      await expect(row(i)).toHaveAttribute('aria-current', 'step')
      await expect(row(i)).toContainText('Continue check')
      await expect(badge(page)).toHaveText('2')
      await row(i).click()
      await expect(answer('fact')).toHaveValue(responses[0])
    }
    await answer('explanation').fill(responses[1])
    if (i % 2 === 0) {
      responses[2] = missed
      ratings[2] = 'Missed'
      await skip(page, 'connection')
    } else await answer('connection').fill(responses[2])
    await move(when + 2 * minute)
    await next(page, 'Apply the idea')
    await expect(page.locator('main')).toContainText(lesson.question)
    await expect(page.locator('main')).not.toContainText(lesson.answer)
    await expect(reading(page)).toHaveCount(0)
    if (i === 1) {
      await press('Control+Enter')
      await expect(answer('application')).toBeFocused()
      await expect(page.locator('main')).not.toContainText(lesson.answer)
      responses[3] = missed
      ratings[3] = 'Missed'
      await skip(page, 'application')
    } else await answer('application').fill(responses[3])
    await move(when + 4 * minute)
    await next(page, 'How did you do?')
    await expect(answer('application')).toHaveCount(0)
    await expect(reading(page)).toBeVisible()
    await expect(page.locator('main')).toContainText(lesson.answer)
    if (i === 0) {
      await press('Tab')
      await expect(reading(page)).toBeFocused()
    }
    const group = (j: number) => page.getByRole('group', { name: parts[j], exact: true })
    const rating = (j: number) => group(j).getByRole('button', { name: ratings[j] })
    if (i === 2) {
      // Space selects immediately, even while the durable write is blocked.
      // A forced browser reload can bypass the unsaved-changes prompt.
      await expect(saved).toBeVisible()
      await withBlockedWrite(page, async () => {
        await rating(0).press('Space')
        await expect(rating(0)).toHaveAttribute('aria-pressed', 'true')
        await expect(page.locator('main').getByText('Saving…', { exact: true })).toBeVisible()
        await expect(saved).toHaveCount(0)
      })
      await expect(saved).toBeVisible()
      await page.reload()
      await expect(rating(0)).toHaveAttribute('aria-pressed', 'true')
      await press('Escape')
      const partial = await journal(page)
      expect(partial.match(/^## \d+\./gm)).toHaveLength(1)
      expect(partial).toContain(visits[0].lesson.title)
      expect(partial).not.toContain(lesson.title)
      await row(i).click()
    } else await rating(0).press('Space')
    if (i === 0) {
      await press('Control+Enter')
      await expect(page.getByRole('alert')).toContainText('Choose a rating')
      await expect(group(1).getByRole('button').first()).toBeFocused()
      await press('Escape')
      await overview()
      await expect(btn(page, 'Export results')).toHaveCount(0)
      await row(i).click()
      await expect(rating(0)).toHaveAttribute('aria-pressed', 'true')
    }
    for (let j = 1; j < 4; j++) await rating(j).click()
    const exposed = i % 3 === 1
    if (exposed) await page.getByRole('checkbox', { name: /got help/ }).check()
    const correction = i % 2 === 1 ? 'My final correction ' + i : ''
    if (correction) await answer('revision').fill(correction)
    await next(page, 'Your self-check')
    const gap = (when - studied) / minute
    const delay = Math.floor(gap / 60) + ' h ' + (gap % 60) + ' min'
    await expect(page.locator('main')).toContainText(
      'Studied for ' + minutes + ' min · Checked ' + delay + ' later',
    )
    await expect(page.locator('main .lab-yours')).toHaveText(responses)
    await expect(page.locator('main strong[data-mark]')).toHaveText(ratings)
    await page.getByText('Your original ideas and practice').click()
    await expect(page.getByText('My practice ' + i, { exact: true })).toBeVisible()
    await expect(saved).toBeVisible()
    await btn(page, 'Back to comparison').click()
    await overview()
    if (due === 1) await expect(badge(page)).toHaveCount(0)
    else await expect(badge(page)).toHaveText(String(due - 1))
    const summary = history.getByRole('button').filter({ hasText: mode + ' · ' + (i + 1) })
    await expect(summary.locator('[data-mark]')).toHaveText(
      ['Fact', 'Explanation', 'Link', 'Application'].map((label, j) => label + ' ' + ratings[j]),
    )
    await expect(summary).toContainText(delay + (i % 2 === 1 || exposed ? ' *' : ''))
    if (i % 2 === 0 && !exposed) await expect(summary).not.toContainText('*')
    completed.set(i, [
      '## ' + (i + 1) + '. ' + lesson.title + ' · ' + mode,
      'Studied ' + stamp(studied) + ' · ' + minutes + ' min including breaks',
      'Delayed check ' + stamp(when) + ' · ' + delay + ' later',
      (i % 2 === 1 ? 'Familiar' : 'New') +
        ' material · ' +
        (exposed ? 'Extra exposure' : 'No extra exposure reported'),
      ...parts.map((title, j) => '### ' + title + ' · ' + ratings[j]),
      ...responses.map((r) => '**First attempt**\n\n' + r),
      ...Object.values(lesson.rubric),
      lesson.question,
      lesson.answer,
      ...(correction ? ['### Correction\n\n' + correction] : []),
      '### Reading\n\n' + lesson.body,
    ])
  }

  const study = (i: number, time: number, minutes: number) =>
    test.step('Read ' + (i + 1) + ' using ' + modes[i], () => read(i, time, minutes))
  const check = (i: number, time: number, due = 1) =>
    test.step('Check ' + (i + 1) + ' · ' + visits[i].lesson.title, () => assess(i, time, due))

  // Week one includes a check exactly at 48 h. Other visits are intentionally
  // late or out of order. A long break is included in one study duration.
  await study(0, monday, 9)
  await expect(row(1)).toContainText('Start early')
  await study(1, monday + day, 11)
  await move(visits[0].studied + 2 * day - 1)
  await page.reload()
  await row(0).click()
  await expect(heading(page)).toHaveText('Give it time')
  await expect(btn(page, 'Start check')).toHaveCount(0)
  await press('Escape')
  await check(0, visits[0].studied + 2 * day)
  await study(2, monday + 2 * day + 2 * hour, 6)
  await study(3, monday + 3 * day - hour, 41)
  await check(2, monday + 4 * day + 3 * hour, 2)
  await check(1, monday + 4 * day + 4 * hour)
  await check(3, monday + 6 * day + hour)
  await study(4, monday + 7 * day, 13)
  await study(5, monday + 8 * day, 8)
  await check(4, monday + 9 * day + hour)
  await study(6, monday + 9 * day + 2 * hour, 10)
  await study(7, monday + 10 * day - hour, 17)
  await check(6, monday + 11 * day + 3 * hour, 2)
  await check(5, monday + 11 * day + 4 * hour)
  await check(7, monday + 13 * day + hour)

  await page.reload()
  await expect(page.locator('main')).toContainText('8 of 8 readings finished · 8 of 8 checks complete')
  await expect(history.getByRole('button')).toHaveCount(8)
  await expect(rows(page).filter({ hasText: 'View result' })).toHaveCount(8)
  await expect(page.locator('.lab-queue [aria-current]')).toHaveCount(0)
  expect(new Set(visits.map((v) => v.lesson.id)).size).toBe(8)
  const text = await journal(page)
  expect(text).toContain('# Lumen · Personal study comparison')
  const chapters = text.split(/\n(?=## \d+\.)/).slice(1)
  expect(chapters).toHaveLength(8)
  for (const [i, entries] of completed) {
    // ICU versions can differ on the narrow space before AM and PM.
    const spaces = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')
    for (const entry of entries) expect(spaces(chapters[i])).toContain(spaces(entry))
    expect(chapters[i].match(/\*\*First attempt\*\*/g)).toHaveLength(4)
  }
  await history
    .getByRole('button')
    .filter({ hasText: modes[0] + ' · 1' })
    .click()
  await expect(heading(page)).toHaveText('Your self-check')
  await expect(reading(page)).toContainText(visits[0].lesson.title)
  await expect(page.locator('main textarea')).toHaveCount(0)
  await press('Escape')
  await overview()
  expect(await libraryCounts()).toBe(before)
  await btn(page, 'Delete comparison').click()
  await expect(dialog).toBeVisible()
  await press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(history.getByRole('button')).toHaveCount(8)
  await btn(page, 'Delete comparison').click()
  await dialog.getByRole('button', { name: 'Delete comparison' }).click()
  await expect(btn(page, 'Start comparison')).toBeVisible()
  await expect(page.getByText('Comparison removed', { exact: true })).toBeVisible()
  await page.reload()
  await expect(btn(page, 'Start comparison')).toBeVisible()
  await expect(btn(page, 'Export results')).toHaveCount(0)
})
