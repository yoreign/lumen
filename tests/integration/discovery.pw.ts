import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test, goToDesk } from './harness'
import { downloadBackup } from './download'
import { blank } from '../../src/seed'
import { exportBackup } from '../../src/backup'
import type { Note } from '../../src/types'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const pair = (p: Page) => p.getByRole('region', { name: 'Compare ideas' })
const dialog = (p: Page) => p.getByRole('dialog')
const options = (p: Page) => p.getByRole('group', { name: 'Compare with' })
const source = (p: Page) => p.getByRole('combobox', { name: 'Starting main note', exact: true })
const filter = (p: Page) => p.getByRole('combobox', { name: 'Filter connections' })
const search = (p: Page) => p.getByLabel('Find in this list')
const anchor = 'Walking routes'
const candidate = 'Wayfinding'
const note = (id: string, title: string, body: string, tags: string[], links: string[] = []): Note => ({
  id,
  title,
  body,
  tags,
  links,
  created: 1,
  updated: 3,
})
const notes = () => [
  note('walk', anchor, 'Shorter paths can lead to unexpected detours.', ['Mobility'], ['map']),
  note('finding', candidate, 'A landmark helps people remember walking routes.', ['Design']),
  note('map', 'A street map', 'Both routes are marked.', ['Design']),
  note(
    'third',
    'Pedestrian traffic',
    'The detours change with traffic on market days.',
    ['Mobility'],
    ['map'],
  ),
  note('another', 'Habit', 'Start small.', ['Learning']),
  note('distant', 'Transit', 'A bus stop shelters passengers.', ['Mobility']),
  note('written', 'An existing link', 'I already know [[Walking routes]].', ['Design']),
]
async function setup(p: Page, items = notes(), connect = true) {
  await goToDesk(p)
  await btn(p, 'Settings').click()
  const file = await exportBackup({ ...blank(), notes: items }, async () => {
    throw Error('Unexpected source')
  })
  await p.getByLabel('Backup file').setInputFiles({
    name: 'discovery.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await btn(p, 'Restore backup').click()
  await expect(p.getByText('Backup loaded', { exact: true })).toBeVisible({ timeout: 30000 })
  if (connect) {
    await p.keyboard.press('g')
    await p.keyboard.press('u')
    await expect(source(p)).toHaveValue('walk')
  }
}
async function accessibility(page: Page) {
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  const issues = report.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => [v.id, v.nodes.slice(0, 2).map((n) => [n.target, n.failureSummary])])
  expect.soft(issues).toEqual([])
}

test('a title mention becomes a directed, undoable link and a labeled question, never an automatic edit', async ({
  page,
}) => {
  test.setTimeout(105_000)
  await setup(page)
  await expect(pair(page).locator('mark')).toHaveText('walking routes')
  await expect(options(page).getByRole('button')).toHaveCount(3)
  await expect(options(page).locator('strong')).toHaveText([
    'Wayfinding',
    'Pedestrian traffic',
    'Transit',
  ])
  await expect(options(page)).toContainText('Via A street map')
  const direction = pair(page).getByRole('group', { name: 'Link direction' })
  await expect(direction.locator('span')).toHaveText([candidate, anchor])
  await page.keyboard.press('j')
  await expect(pair(page)).toContainText('Pedestrian traffic')
  await expect(pair(page)).toContainText('A street map')
  await page.keyboard.press('k')
  await page.keyboard.press('d')
  await expect(direction.locator('span')).toHaveText([anchor, candidate])
  await page.keyboard.press('l')
  await expect(page.locator('.find-recent')).toContainText('Linked Walking routes → Wayfinding')
  await page.keyboard.press('z')
  await expect(page.locator('.find-recent')).toHaveCount(0)
  await expect(direction.locator('span')).toHaveText([candidate, anchor])
  await btn(page, 'Link main notes').click()
  await expect(page.locator('.find-recent')).toContainText('Linked Wayfinding → Walking routes')
  await page.keyboard.press('y')
  const relation = dialog(page).getByLabel('Relationship')
  await relation.fill('makes it easier to learn')
  await dialog(page).getByLabel('Also create a flashcard').check()
  await relation.press('Control+Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.find-recent')).toContainText('Edit description')
  await expect(page.locator('.find-recent')).not.toContainText('Undo')
  await expect(page.getByText('Link described and flashcard saved', { exact: true })).toBeVisible()
  await page.keyboard.press('z')
  await page.reload()
  await expect(options(page)).not.toContainText(candidate)
  await btn(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes[0].links).toEqual(['map'])
  expect(data.notes[1]).toMatchObject({
    links: ['walk'],
    descriptions: [{ to: 'walk', label: 'makes it easier to learn' }],
  })
  expect(data.notes.map((n) => n.body)).toEqual(notes().map((n) => n.body))
  expect(data.cards).toHaveLength(1)
  expect(data.cards[0]).toMatchObject({
    deck: 'Connections',
    noteId: 'finding',
    back: 'Wayfinding makes it easier to learn Walking routes',
  })
})
test('discovery preserves a selected note across Atlas and Notes, supports manual comparison and creates a new bridge note', async ({
  page,
}) => {
  test.setTimeout(80_000)
  await setup(page, notes(), false)
  await page.goto('/#atlas/finding')
  await expect(page.locator('.atlas-panel h1')).toHaveText(candidate)
  await page.keyboard.press('u')
  await expect(source(page)).toHaveValue('finding')
  await btn(page, 'Open main note').click()
  await expect(page.locator('article h1')).toHaveText(candidate)
  await page.keyboard.press('u')
  await expect(source(page)).toHaveValue('finding')
  await filter(page).selectOption('mentions')
  await expect(options(page).getByRole('button')).toHaveCount(1)
  await filter(page).selectOption('all')
  await filter(page).press('Tab')
  await expect(search(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(search(page)).not.toBeFocused()
  await page.keyboard.press('/')
  await expect(search(page)).toBeFocused()
  await search(page).fill('start small')
  await search(page).press('Enter')
  await expect(pair(page)).toContainText('Habit')
  await page.keyboard.press('x')
  const response = 'Signs help repeat a route with less effort.'
  await dialog(page).getByLabel('Your connection').fill(response)
  await page.keyboard.press('Control+Enter')
  await expect(dialog(page)).toContainText('Check your reasoning')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('heading', { name: 'Wayfinding × Habit', exact: true })).toBeVisible()
  await btn(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes.at(-1)).toMatchObject({ body: response, links: ['finding', 'another'] })
  expect(data.cards).toHaveLength(1)
  expect(data.cards[0].noteId).toBe(data.notes.at(-1)?.id)
})

test('discovery handles empty filters and compact screens and has accessible controls in both palettes', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await setup(page)
  await expect(pair(page)).toBeVisible()
  await accessibility(page)
  await btn(page, 'Settings').click()
  await btn(page, 'Night').click()
  await page.keyboard.press('Escape')
  await filter(page).selectOption('across')
  await expect(options(page).getByRole('button')).toHaveCount(2)
  await filter(page).selectOption('path')
  await expect(options(page).getByRole('button')).toHaveCount(1)
  await search(page).fill('not a real note')
  await btn(page, 'Show all unconnected').click()
  await expect(options(page).getByRole('button')).toHaveCount(4)
  for (const width of [1280, 901, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 775 })
    await page.evaluate(() => document.fonts.ready)
    const overflows = await page
      .locator('main,.discovery,.find-layout,.find-list,.find-pair,.find-direction,.find-actions')
      .evaluateAll((els) =>
        els.filter((el) => el.scrollWidth > el.clientWidth + 2).map((el) => el.className),
      )
    expect.soft(overflows).toEqual([])
  }
  await options(page).getByRole('button').last().click()
  await expect(pair(page)).toBeInViewport()
  await accessibility(page)
})
test('a new scan replaces an earlier selection, finds late mentions, and covers all 10,000 notes in a worker', async ({
  page,
}) => {
  test.setTimeout(190_000)
  const items = notes()
  for (let i = items.length; i < 10000; i++) {
    items.push(
      note(
        's' + i,
        'Field observation ' + i,
        'Orientation and personal geography. The reference point ' + i + ' changed twice. '.repeat(8),
        ['Urban design'],
      ),
    )
  }
  items.at(-1)!.body += ' Wayfinding is a distinct skill. A station sign marks the entrance.'
  const workers: string[] = []
  page.on('worker', (w) => workers.push(w.url()))
  await setup(page, items)
  await source(page).selectOption('finding')
  await filter(page).selectOption('mentions')
  await expect(options(page)).toContainText('Field observation 9999', { timeout: 30000 })
  await expect(source(page)).toHaveValue('finding')
  await expect(options(page).getByRole('button')).toHaveCount(2)
  expect(workers.some((url) => url.includes('scanner.worker'))).toBe(true)
  await filter(page).selectOption('all')
  await search(page).fill('entrance')
  await expect(pair(page)).toContainText('Field observation 9999', { timeout: 30000 })
  await expect(pair(page).locator('.find-passage').last().locator('mark')).toHaveText('entrance')
  await expect(options(page).getByRole('button')).toHaveCount(1)
  await search(page).press('Escape')
  await expect(options(page).getByRole('button')).toHaveCount(6)
})
