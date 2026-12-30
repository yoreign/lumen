import type { Page } from '@playwright/test'
import { expect, goToDesk, test } from './harness'

const title = 'When should I close the book?'
const ordinary = 'What makes a memory last?'
const first = 'Fluency and familiarity'
const fourth = 'Feedback loops'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const dialog = (p: Page) => p.getByRole('dialog')
const selected = (p: Page) => p.getByRole('complementary', { name: 'Selected step' })
const choice = (p: Page) => dialog(p).locator('.palette-row.selected')
const maps = (p: Page) => field(p, 'Search maps and tags')

async function index(p: Page) {
  await p.keyboard.press('g')
  await p.keyboard.press('a')
  await expect(maps(p)).toBeVisible()
}

async function sample(p: Page) {
  await goToDesk(p)
  await index(p)
  await button(p, 'Add sample structure note').click()
  await expect(selected(p)).toContainText(first)
}

async function palette(p: Page, query: string) {
  await p.keyboard.press('Control+k')
  const input = field(p, 'Search workspace')
  await expect(input).toBeFocused()
  await input.fill(query)
  return input
}

test('map search jumps from step four to a matching Why here, title or premise', async ({ page }) => {
  await sample(page)
  for (let n = 0; n < 3; n++) await page.keyboard.press('j')
  await expect(selected(page)).toContainText(fourth)
  await page.keyboard.press('Escape')
  await expect(maps(page)).toBeVisible()
  await page.keyboard.press('/')
  await expect(maps(page)).toBeFocused()
  await maps(page).fill('puzzle')
  const card = page.locator('.map-summary')
  await expect(card).toContainText('Why here')
  await expect(card).toContainText('Start with the puzzle')
  await maps(page).press('Enter')
  await expect(selected(page)).toContainText(first)
  await index(page)
  await maps(page).fill(fourth)
  await expect(card).toContainText(fourth)
  await card.click()
  await expect(selected(page)).toContainText(fourth)
  // A match on the whole map should leave our last step in place.
  await index(page)
  await maps(page).fill('recognizing')
  await expect(card).toContainText('Premise')
  await maps(page).press('Enter')
  await expect(selected(page)).toContainText(fourth)
  await index(page)
  await (await palette(page, title)).press('Enter')
  await expect(selected(page)).toContainText(fourth)
  const search = await palette(page, 'puzzle')
  await expect(choice(page)).toContainText('Structure note')
  await expect(choice(page)).toContainText('puzzle')
  await search.press('Enter')
  await expect(selected(page)).toContainText(first)
  await (await palette(page, 'maps: ' + fourth)).press('Enter')
  await expect(selected(page)).toContainText(fourth)
  await (await palette(page, 'board:puzzle')).press('Shift+Enter')
  await expect(button(page, 'Open in Maps')).toBeFocused()
  await expect(button(page, 'Write in Studio')).toBeVisible()
  await expect(button(page, 'Think in Flow')).toBeVisible()
  await page.keyboard.press('m')
  await expect(selected(page)).toContainText(first)
  await (await palette(page, 'map: ' + fourth)).press('Shift+Enter')
  await expect(button(page, 'Think in Flow')).toBeVisible()
  await page.keyboard.press('f')
  await expect(page.getByRole('combobox', { name: 'First idea' })).toHaveValue('idea-5')
})

test('Studio follows a search for another step on the current board', async ({ page }) => {
  await sample(page)
  await page.keyboard.press('w')
  const active = page.getByRole('region', { name: 'Map outline' }).locator('[aria-current="step"]')
  await expect(active).toContainText(first)
  await page.keyboard.press('v')
  await expect(button(page, 'Sources and ideas')).toHaveAttribute('aria-pressed', 'true')
  await (await palette(page, 'map: ' + fourth)).press('Shift+Enter')
  await expect(button(page, 'Write in Studio')).toBeVisible()
  await page.keyboard.press('w')
  await expect(active).toContainText(fourth)
  await page
    .getByRole('navigation', { name: 'Study modes' })
    .getByRole('button', { name: 'Maps' })
    .click()
  await expect(selected(page)).toContainText(fourth)
})

test('a hidden Studio map exposes only its title and resumes the private attempt', async ({ page }) => {
  await sample(page)
  await (await palette(page, 'map:puzzle')).press('Shift+Enter')
  await expect(button(page, 'Write in Studio')).toBeVisible()
  await page.keyboard.press('w')
  await expect(page).toHaveURL(/#studio\//)
  const text = field(page, 'Your synthesis')
  await text.fill('Original synthesis phrase')
  await button(page, 'Hide sources').click()
  await expect(button(page, 'Show sources')).toBeVisible()
  await text.fill('Private recollection phrase')
  await text.press('Escape')
  const input = await palette(page, 'map: puzzle')
  for (const query of [
    'map: puzzle',
    'map: recognizing',
    'map: ' + fourth,
    'board: original synthesis',
    'board: private recollection',
  ]) {
    await input.fill(query)
    await expect(dialog(page).getByText('No matches found.')).toBeVisible()
  }
  await input.fill('map: ' + title)
  await expect(choice(page)).toContainText(title)
  await expect(dialog(page).locator('.palette-more')).toHaveCount(0)
  await expect(dialog(page)).not.toContainText('puzzle')
  await input.fill('> Maps')
  await input.press('Enter')
  const tile = page.locator('.map-summary')
  await expect(tile).toContainText('Resume in Studio')
  await expect(tile.locator('svg.atlas-sketch')).toHaveCount(0)
  await expect(tile).not.toContainText('recognizing')
  await maps(page).fill('puzzle')
  await expect(page.getByText('No maps or tags found.')).toBeVisible()
  await maps(page).fill(title)
  await maps(page).press('Enter')
  await expect(button(page, 'Show sources')).toBeVisible()
  await expect(text).toHaveValue('Private recollection phrase')

  // An existing member and an outsider see the same sealed board.
  for (const note of [first, 'Interleaved practice']) {
    await (await palette(page, 'note: ' + note)).press('Enter')
    await expect(page.locator('.note-maps')).toBeVisible()
    await expect(page.locator('.note-maps')).not.toContainText(title)
    await page.keyboard.press('t')
    const row = dialog(page).getByRole('button', { name: new RegExp(title.slice(0, -1)) })
    await expect(row).toContainText('Resume in Studio')
    await expect(row).not.toContainText('6 notes')
    await row.click()
    await expect(text).toHaveValue('Private recollection phrase')
  }
})

test('the narrow Maps filter includes hubs and keeps ordinary Studio boards in Boards', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 650 })
  await goToDesk(page)
  await index(page)
  await button(page, 'New map').click()
  const topic = 'Cognitive effort'
  await field(page, 'Map title').fill(topic)
  await button(page, 'Create Topic hub').click()
  await expect(page.getByRole('heading', { name: topic })).toBeVisible()
  const input = await palette(page, 'effort')
  const filter = dialog(page).getByLabel('Search in', { exact: true })
  await filter.selectOption('map')
  await expect(input).toHaveValue('map: effort')
  await expect(choice(page)).toContainText('Topic hub')
  await input.press('Shift+Enter')
  await expect(button(page, 'Open in Maps')).toBeFocused()
  await expect(button(page, 'Think in Flow')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await input.fill('map: ' + ordinary)
  await expect(dialog(page).getByText('No matches found.')).toBeVisible()
  await filter.selectOption('board')
  await expect(choice(page)).toContainText('Studio board')
  await expect(dialog(page).locator('.palette-more')).toHaveCount(0)
  await input.press('Enter')
  await expect(page).toHaveURL(/#studio\/sample-board$/)
  await expect(page.getByRole('heading', { name: ordinary })).toBeVisible()
})

test('a background pin never changes the map attached to the current Studio editor', async ({
  page: p,
}) => {
  await sample(p)
  await index(p)
  await button(p, 'Create Topic hub for Memory').click()
  const other = 'Memory in context'
  await field(p, 'Map title').fill(other)
  await button(p, 'Create Topic hub').click()
  await expect(p.getByRole('heading', { name: other })).toBeVisible()
  const id = p.url().split('/').at(-1)
  await p.keyboard.press('g')
  await p.keyboard.press('s')
  await expect(p).toHaveURL(/#studio$/)
  await expect(p.getByRole('heading', { name: other })).toBeVisible()
  const prompt = await palette(p, 'note: Feedback loops')
  await prompt.press('Shift+Enter')
  await button(p, 'Pin to Studio').click()
  const pick = dialog(p).getByRole('combobox', { name: 'Board', exact: true })
  await expect(pick).toHaveValue(id!)
  await pick.selectOption('sample-train')
  await expect(dialog(p).getByLabel('Open the board after adding')).not.toBeChecked()
  await button(p, 'Add to board').click()
  await expect(p.getByText('Added to Studio', { exact: true })).toBeVisible()
  await expect(p.getByRole('heading', { name: other })).toBeVisible()
  await button(p, 'Flow').click()
  await expect(p).toHaveURL(new RegExp('#bridge/' + id + '$'))
  await p.getByRole('navigation', { name: 'Study modes' }).getByRole('button', { name: 'Maps' }).click()
  await expect(p).toHaveURL(new RegExp('#maps/' + id + '$'))
})
