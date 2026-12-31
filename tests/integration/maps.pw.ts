import type { Page } from '@playwright/test'
import { expect, test, goToDesk } from './harness'
import { downloadBackup } from './download'
import { rejectWrite } from './blocked'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const modal = (p: Page) => p.getByRole('dialog')
const step = (p: Page) => p.getByRole('complementary', { name: 'Selected step' })
const search = (p: Page) => field(p, 'Find main notes to add')
const sample = 'When should I close the book?'
async function index(p: Page) {
  await goToDesk(p)
  await p.keyboard.press('g')
  await p.keyboard.press('a')
  await expect(btn(p, 'New map')).toBeVisible()
}
async function backup(p: Page) {
  await btn(p, 'Settings').click()
  return (await downloadBackup(p)).data
}
async function sampleMap(p: Page) {
  await index(p)
  await btn(p, 'Add sample structure note').click()
  await expect(p.getByRole('heading', { name: sample, exact: true })).toBeVisible()
}
async function addMap(p: Page, title: string) {
  await btn(p, 'New map').click()
  await field(p, 'Map title').fill(title)
  await btn(p, 'Create Topic hub').click()
  await expect(p.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

test('order, branches, reasons and main-note links have separate identities', async ({ page: p }) => {
  await sampleMap(p)
  await expect(btn(p, 'Review 6')).toBeEnabled()
  await expect(step(p)).toContainText('Fluency and familiarity')
  await p.keyboard.press('j')
  await expect(step(p)).toContainText('Retrieval practice')
  await p.keyboard.press('Shift+ArrowDown')
  await expect(step(p)).toContainText('4 of 6')
  await p.keyboard.press('v')
  const outline = p.getByRole('group', { name: 'Map outline' })
  await expect(outline.getByRole('button').nth(4)).toContainText('Retrieval cues')
  await p.keyboard.press('y')
  const reason = 'Why practice before closing the page?'
  await field(p, 'Reason for this place').fill(reason)
  await p.keyboard.press('Control+Enter')
  await expect(outline).toContainText(reason)
  await p.keyboard.press('j')
  await p.keyboard.press('Shift+ArrowLeft')
  await expect(step(p)).toContainText('Main note · Step 4')
  await p.keyboard.press('Enter')
  await expect(p.getByRole('article')).toContainText('Retrieval cues')
  await p.getByRole('article').getByRole('button', { name: sample, exact: true }).click()
  await expect(step(p)).toContainText('Retrieval cues')
  const data = await backup(p)
  const b = data.boards!.find((b) => b.title === sample)!
  expect(b.items).toHaveLength(0)
  expect(b.structure?.steps.map((s) => [s.noteId, s.level ?? 0])).toEqual([
    ['idea-3', 0],
    ['idea-5', 0],
    ['idea-6', 1],
    ['idea-0', 0],
    ['idea-2', 0],
    ['idea-1', 0],
  ])
  expect(b.structure?.steps[3].reason).toBe(reason)
  expect(data.notes.find((n) => n.id === 'idea-0')?.links).toEqual([
    'idea-1',
    'idea-3',
    'idea-5',
    'idea-10',
  ])
  expect(data.logs).toEqual([])
})

test('create a hub and pick notes by keyboard across queries, with one new note through a failed save', async ({
  page: p,
}) => {
  await index(p)
  const title = 'Feedback in a classroom'
  await addMap(p, title)
  await p.keyboard.press('/')
  for (const q of ['Delays in a system', 'Retrieval practice']) {
    await search(p).fill(q)
    await search(p).press('Enter')
  }
  await expect(btn(p, 'Add 2 main notes')).toBeEnabled()
  await search(p).press('Control+Enter')
  await expect(step(p)).toContainText('Delays in a system')
  await btn(p, 'Add main notes').click()
  await btn(p, 'Write a new main note').click()
  await expect(modal(p)).toContainText('Adding to ' + title)
  const idea = 'The next test measures the correction'
  await field(p, 'Note title').fill(idea)
  await field(p, 'Note').fill('Describe how feedback changes what I try next.')
  await rejectWrite(p, 'notes')
  await p.keyboard.press('Control+Enter')
  await btn(p, 'Retry').click()
  await expect(btn(p, 'Open saved main note')).toBeVisible()
  await expect(step(p)).toContainText(idea)
  await p.reload()
  await expect(btn(p, 'Review 2')).toBeEnabled()
  await btn(p, 'Outline').click()
  const list = p.getByRole('group', { name: 'Map outline' })
  await expect(list.getByRole('button')).toHaveCount(3)
  await expect(list).toContainText(idea)
  const data = await backup(p)
  const b = data.boards!.find((b) => b.title === title)!
  const newNote = data.notes.find((n) => n.title === idea)!
  expect(b.structure?.kind).toBe('hub')
  expect(b.structure?.steps.map((s) => s.noteId)).toEqual(['idea-6', 'idea-0', newNote.id])
  expect(newNote.links).toEqual([])
})

test('topic practice and map review use one schedule and never touch unrelated cards', async ({
  page: p,
}) => {
  // Existing bookmarks with mixed case still open the canonical topic.
  await p.goto('/#notes/tag:Memory')
  await expect(p.getByRole('heading', { name: 'memory', exact: true })).toBeVisible()
  const input = field(p, 'Search notes')
  await input.fill('The spacing effect')
  await input.blur()
  await expect(btn(p, 'Practice 1')).toBeEnabled()
  await p.keyboard.press('Shift+r')
  const prompt = 'How would you distribute three practice attempts for a test next month?'
  const region = (name: string) => p.getByRole('region', { name, exact: true })
  await expect(region('Practice')).toContainText(prompt)
  await p.keyboard.press('Space')
  await p.keyboard.press('4')
  await expect(p.getByText('Your review schedule is unchanged.')).toBeVisible()
  await p.keyboard.press('Escape')
  await input.fill('The spacing effect')
  await btn(p, 'Create Topic hub · 1').click()
  await expect(field(p, 'Map title')).toHaveValue('memory')
  await btn(p, 'Create Topic hub').click()
  await expect(btn(p, 'Review 1')).toBeEnabled()
  await p.keyboard.press('r')
  await expect(region('Review')).toContainText(prompt)
  await p.keyboard.press('Space')
  await p.keyboard.press('4')
  await expect(p.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(btn(p, 'Review 0')).toBeDisabled()
  await expect(btn(p, 'Practice 1')).toBeEnabled()
  const data = await backup(p)
  expect(data.logs.map((log) => log.cardId)).toEqual([data.cards.find((c) => c.front === prompt)!.id])
})

test('a missing step retains its identity after deletion and can be restored from its map', async ({
  page: p,
}) => {
  await sampleMap(p)
  await btn(p, 'Open main note').click()
  await btn(p, 'Delete main note').click()
  await modal(p).getByRole('button', { name: 'Delete main note', exact: true }).click()
  await expect(p.getByText('Main note deleted', { exact: true })).toBeVisible()
  await p.keyboard.press('g')
  await p.keyboard.press('a')
  await expect(btn(p, 'New map')).toBeVisible()
  await p.getByRole('button', { name: /When should I close/ }).click()
  await expect(step(p)).toContainText('Missing note')
  await btn(p, 'Note history').click()
  await btn(p, 'Restore note').click()
  await modal(p).getByRole('button', { name: 'Restore note', exact: true }).click()
  const article = p.getByRole('article')
  await expect(article).toContainText('Fluency and familiarity')
  await article.getByRole('button', { name: sample, exact: true }).click()
  await expect(step(p)).not.toContainText('Missing note')
  await expect(btn(p, 'Review 6')).toBeVisible()
})

test('at 320 pixels a long map title and branches stay within reach on a touch screen', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 600 })
  await sampleMap(p)
  await expect(btn(p, 'Outline')).toHaveAttribute('aria-pressed', 'true')
  await btn(p, 'Edit map').click()
  const long = 'Branch'.repeat(40)
  await field(p, 'Map title').fill(long)
  await modal(p)
    .getByRole('button', { name: /Topic hub/ })
    .click()
  await btn(p, 'Save map').click()
  await expect(p.getByRole('heading', { name: long })).toBeVisible()
  await btn(p, 'Diagram').click()
  await btn(p, 'Fit diagram').click()
  await btn(p, 'Next step').click()
  await btn(p, 'Move branch down').click()
  await btn(p, 'Outline').click()
  await expect(step(p)).toContainText('Retrieval practice')
  for (const el of [p.locator('main'), p.locator('.map-room'), step(p), p.locator('.map-outline')])
    expect(await el.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
})
