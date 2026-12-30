import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { downloadBackup } from './download'
import { rejectWrite } from './blocked'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const modal = (p: Page) => p.getByRole('dialog')
const inspector = (p: Page) => p.getByRole('complementary', { name: 'Selected step' })
const selected = (p: Page) => inspector(p).getByRole('heading')
const newIdea = 'A blank page removes the prompt'
const claim = 'Try this when recall may be riding on the original layout.'
const reason = 'A test of how strongly the diagram guides thinking.'
const first = 'Fluency and familiarity'
const outside = 'Working memory'
async function start(p: Page) {
  await p.goto('/#maps')
  await btn(p, 'Add sample structure note').click()
  await expect(selected(p)).toHaveText(first)
}

async function newThought(p: Page, title = newIdea) {
  await p.keyboard.press('b')
  await expect(modal(p).getByRole('heading')).toHaveText('Continue a thought')
  await expect(btn(p, 'Follow')).toHaveAttribute('aria-pressed', 'true')
  await field(p, 'Note title').fill(title)
  await field(p, 'Note').fill(claim)
  await field(p, 'Why here').fill(reason)
}
async function backup(p: Page) {
  await btn(p, 'Settings').click()
  return (await downloadBackup(p)).data
}

test('continue after an existing branch, without inserting the new note as evidence', async ({
  page: p,
}) => {
  await start(p)
  await p.keyboard.press('j')
  await expect(selected(p)).toHaveText('Retrieval practice')
  await newThought(p)
  await expect(p.getByLabel('Continue from a main note').locator('option:checked')).toHaveText(
    'Retrieval practice',
  )
  await field(p, 'Note').press('Control+Enter')
  await expect(selected(p)).toHaveText(newIdea)
  await expect(inspector(p)).toContainText(reason)
  await p.keyboard.press('k')
  await expect(selected(p)).toHaveText('Retrieval cues')
  await p.keyboard.press('j')
  await p.keyboard.press('w')
  await expect(
    p.getByRole('region', { name: 'Map outline' }).locator('[aria-current="step"]'),
  ).toContainText(newIdea)
  const data = await backup(p)
  const child = data.notes.find((n) => n.title === newIdea)!
  expect(child.predecessor).toBe('idea-0')
  expect(child.links).toEqual([])
  expect(child.body).toBe(claim)
  const board = data.boards?.find((b) => b.id === 'sample-train')!
  expect(board.items).toHaveLength(0)
  expect(board.structure?.steps[3]).toMatchObject({ noteId: child.id, reason })
  expect(board.structure?.steps[3].level ?? 0).toBe(0)
  expect(data.cards).toHaveLength(12)
})

test('a paused side branch keeps the reason and unlink decision, then survives a failed write', async ({
  page: p,
}) => {
  await start(p)
  await newThought(p)
  await btn(p, 'Branch').click()
  await p.getByLabel('Continue from a main note').selectOption('')
  await p.keyboard.press('Escape')
  await expect(modal(p)).toHaveCount(0)
  await p.reload()
  await btn(p, 'New').click()
  await p.getByRole('button', { name: /Resume main note/ }).click()
  await expect(btn(p, 'Branch')).toHaveAttribute('aria-pressed', 'true')
  await expect(field(p, 'Why here')).toHaveValue(reason)
  await expect(p.getByLabel('Continue from a main note')).toHaveValue('')
  await rejectWrite(p, 'notes')
  await btn(p, 'Save main note').click()
  await btn(p, 'Retry').click()
  await expect(selected(p)).toHaveText(newIdea)
  await expect(inspector(p)).toContainText('1.1')
  await p.reload()
  const data = await backup(p)
  const child = data.notes.filter((n) => n.title === newIdea)
  expect(child).toHaveLength(1)
  expect(child[0].links).toHaveLength(0)
  expect(child[0].predecessor).toBeUndefined()
  const steps = data.boards?.find((b) => b.id === 'sample-train')!.structure!.steps
  expect(steps?.[1]).toMatchObject({ noteId: child[0].id, level: 1, reason })
  expect(steps).toHaveLength(7)
})

test('a related note can start paired Flow or join a map without adding a direct link', async ({
  page: p,
}) => {
  await start(p)
  await p.keyboard.press('u')
  const search = field(p, 'Filter possible links')
  await expect(search).toBeFocused()
  await btn(p, 'On this map').click()
  await search.fill('The spacing effect')
  await btn(p, 'Think together').click()
  await expect(p.getByRole('combobox', { name: 'Second idea' })).toHaveValue('idea-1')
  await p.keyboard.press('Escape')
  await expect(selected(p)).toHaveText(first)
  await btn(p, 'Find connections').click()
  await btn(p, 'Elsewhere').click()
  await search.fill(outside)
  await modal(p).getByRole('button', { name: 'Add to map' }).click()
  await expect(selected(p)).toHaveText(outside)
  const data = await backup(p)
  const member = data.notes.find((n) => n.title === outside)!
  const map = data.boards?.find((b) => b.id === 'sample-train')
  expect(map?.structure?.steps.at(-1)?.noteId).toBe(member.id)
  expect(data.notes.find((n) => n.id === 'idea-3')!.links).not.toContain(member.id)
  expect(member.links).not.toContain('idea-3')
  expect(data.noteHistory ?? []).toHaveLength(0)
})

test('a narrow screen supports directional links to an idea outside the map', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 640 })
  await start(p)
  await btn(p, 'Find connections').click()
  await btn(p, 'Elsewhere').click()
  const search = field(p, 'Filter possible links')
  await search.fill(outside)
  await search.press('Enter')
  await expect(modal(p).getByRole('heading')).toHaveText('Review a new link')
  await expect(btn(p, 'Save link')).toBeDisabled()
  await expect(modal(p)).toContainText(first)
  await expect(modal(p)).toContainText(outside)
  await btn(p, 'Reverse direction').click()
  await btn(p, 'depends on').click()
  const why = p.getByRole('textbox', { name: /Why are these connected/ })
  await why.fill(reason)
  expect(await modal(p).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await btn(p, 'Save link').click()
  await expect(selected(p)).toHaveText(first)
  const linked = p.getByRole('region', { name: 'Note relationships' })
  await expect(linked).toBeFocused()
  await expect(linked).toContainText('Backlink')
  await expect(linked).toContainText(outside + ' depends on ' + first)
  await expect(linked).toContainText(reason)
  await expect(btn(p, 'Add to map')).toBeInViewport()
  await p.keyboard.press('u')
  await btn(p, 'Elsewhere').click()
  await search.fill(outside)
  await expect(modal(p)).toContainText('No matches here')
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 1280, height: 800 })
  const data = await backup(p)
  const other = data.notes.find((n) => n.title === outside)!
  expect(other.links).toContain('idea-3')
  expect(other.descriptions).toContainEqual({ to: 'idea-3', label: 'depends on', reason })
  expect(data.boards?.find((b) => b.id === 'sample-train')?.structure?.steps).toHaveLength(6)
  expect(data.cards).toHaveLength(12)
})
