import type { Page } from '@playwright/test'
import { blank } from '../../src/seed'
import { exportBackup } from '../../src/backup'
import { newMap } from '../../src/maps/model'
import { assignAddresses } from '../../src/zettel/branches'
import type { Note } from '../../src/types'
import { expect, test, goToDesk } from './harness'
import { downloadBackup } from './download'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
function row(id: string, title: string, change: Partial<Note> = {}): Note {
  return { id, title, created: 1, updated: 1, body: title, tags: ['Memory'], links: [], ...change }
}
async function fixture(p: Page, withReply = false) {
  const notes = assignAddresses([
    row('a', 'Rereading feels easy', { links: ['src'] }),
    row('b', 'Practice feedback', { links: ['src'] }),
    row('c', 'Familiarity can mislead', { predecessor: 'a' }),
    row('d', 'Another response', { predecessor: 'a' }),
    ...(withReply ? [row('reply', 'Recall reveals the gap', { predecessor: 'c' })] : []),
    row('jot', 'Unfiled thought', { role: 'fleeting', links: ['a', 'b'] }),
    row('src', 'Marked text', {
      role: 'reference',
      source: { bookId: 'example', page: 42, entryId: 'src', quote: 'A passage' },
    }),
    row('second', 'A second entry', {
      role: 'reference',
      source: { bookId: 'example', page: 65, entryId: 'second', quote: 'Later evidence' },
    }),
  ])
  const hub = newMap('Looking at memory', 'hub', ['a', 'b'])
  const first = newMap('Different starting points', 'train', ['a', 'c', 'b'])
  const second = newMap('Another order', 'train', ['b', 'c', 'a'])
  second.structure!.showInConnections = true
  const library = { ...blank(), notes, boards: [first, second, hub] }
  const file = await exportBackup(library, async () => {
    throw new Error('No files expected')
  })
  await goToDesk(p)
  await button(p, 'Settings').click()
  await p.getByLabel('Backup file').setInputFiles({
    name: 'branches.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await button(p, 'Restore backup').click()
  await expect(p.getByText('Backup loaded', { exact: true })).toBeVisible({ timeout: 30000 })
  await p.goto('/#atlas/a')
  await expect(p.locator('.atlas-node[data-kind=main]')).toHaveCount(withReply ? 5 : 4)
  return { first, second, hub }
}

test('a phone keeps the selected idea in view when switching between Maps and Connections', async ({
  page: p,
}) => {
  const { second } = await fixture(p)
  await p.setViewportSize({ width: 320, height: 640 })
  const openDiagram = async () => {
    await button(p, 'Diagram').click()
    await expect(p.locator('.map-vertex[aria-current=step]')).toBeInViewport({ ratio: 0.95 })
  }
  await p.goto('/#maps/' + second.id)
  await openDiagram()
  await p.goto('/#atlas')
  await p.locator('.atlas-node').first().waitFor()
  await p.keyboard.press('/')
  const search = p.getByLabel('Find in Connections')
  await expect(search).toBeFocused()
  await search.fill(second.title)
  await search.press('Enter')
  const selected = p.locator('.atlas-node[aria-pressed=true]')
  await expect(selected).toContainText(second.title)
  await expect(selected).toBeInViewport({ ratio: 0.95 })
  const panel = p.locator('.atlas-panel')
  await panel.getByRole('button', { name: /Rereading feels easy/ }).focus()
  await p.keyboard.press('Enter')
  const heading = panel.getByRole('heading', { name: 'Rereading feels easy' })
  await expect(heading).toBeFocused()
  await expect(heading).toBeInViewport()
  await p.keyboard.press('Tab')
  await expect(panel.getByLabel('Show Folgezettel IDs')).toBeFocused()
  await search.fill(second.title)
  await search.press('Enter')
  await button(p, 'Open structure note').click()
  await openDiagram()
})

test('deleting an earlier main note requires a decision and preserves surviving branch IDs', async ({
  page: p,
}) => {
  await fixture(p, true)
  await p.goto('/#notes/a')
  const trigger = button(p, 'Delete main note')
  await trigger.click()
  const modal = p.getByRole('dialog')
  const confirm = modal.getByRole('button', { name: 'Delete main note' })
  const detach = modal.getByRole('checkbox', { name: /Keep these branches as separate trains/ })
  await expect(confirm).toBeDisabled()
  await expect(modal.locator('.impact-branches li')).toHaveText([
    'Familiarity can mislead',
    'Another response',
  ])
  await detach.check()
  await button(p, 'Cancel').click()
  await expect(trigger).toBeFocused()
  await expect(p.locator('.idea-train')).toContainText('Familiarity can mislead')
  await trigger.click()
  await expect(detach).not.toBeChecked()
  await expect(confirm).toBeDisabled()
  await detach.check()
  await confirm.click()
  await expect(p.getByText('Main note deleted', { exact: true })).toBeVisible()
  await p.reload()
  await p.goto('/#atlas/c')
  await button(p, 'Original branches').click()
  await expect(p.locator('.atlas-node')).toHaveCount(2)
  await expect(p.locator('path[data-kind=branch]')).toHaveCount(1)
  await expect(p.locator('.atlas-panel')).not.toContainText('Continues from')
  await p.getByLabel('Show Folgezettel IDs').check()
  await expect(p.locator('.atlas-node[data-kind=main]')).toContainText(['1.1a', '1.1a1'])
  await button(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(data.notes.some((n) => n.id === 'a')).toBe(false)
  for (const [id, address] of [
    ['c', '1.1a'],
    ['d', '1.1b'],
  ]) {
    const note = data.notes.find((n) => n.id === id)
    expect(note?.predecessor).toBeUndefined()
    expect(note?.address).toEqual(address)
  }
  expect(data.notes.find((n) => n.id === 'reply')).toMatchObject({ address: '1.1a1', predecessor: 'c' })
})
test('Connections separates map membership from actual paths and original branches', async ({
  page: p,
}) => {
  const { second } = await fixture(p)
  const panel = p.locator('.atlas-panel')
  const search = p.getByLabel('Find in Connections')
  const select = async (q: string) => {
    await search.fill(q)
    await search.press('Enter')
  }
  await expect(p.locator('.atlas-node[data-kind=hub]')).toHaveCount(1)
  await expect(p.locator('.atlas-node[data-kind=train]')).toHaveCount(1)
  await expect(p.locator('path[data-kind=membership]')).toHaveCount(5)
  await expect(p.locator('path[data-kind=branch]')).toHaveCount(2)
  await button(p, 'Follow train of thought').click()
  await select('Practice feedback')
  await expect(p.getByText(/No train of thought yet/)).toBeVisible()
  await expect(button(p, 'Create structure note')).toHaveCount(0)
  await button(p, 'Original branches').click()
  await expect(p.locator('.atlas-node')).toHaveCount(3)
  await expect(p.locator('path[data-kind=branch]')).toHaveCount(2)
  await expect(panel).not.toContainText('1.1a')
  await select('1.1a')
  await expect(panel.locator('h1')).toHaveText('Familiarity can mislead')
  await panel.getByLabel('Show Folgezettel IDs').check()
  await expect(panel.locator('h1')).toContainText('1.1a')
  await button(p, 'Follow train of thought').click()
  await select('1.1b')
  await expect(panel).toContainText('Train of thought · 2 steps')
  await button(p, 'Create structure note').click()
  await p.getByLabel('Map title').fill('Paths as outlines')
  await p.getByRole('dialog').getByRole('button', { name: 'Create structure note', exact: true }).click()
  await expect(p.getByLabel('Show in Connections')).not.toBeChecked()
  await p.getByLabel('Show in Connections').check()
  await expect(p.getByText('Structure note shown in Connections', { exact: true })).toBeVisible()
  await p.reload()
  await expect(p.getByLabel('Show in Connections')).toBeChecked()
  await p.goto('/#atlas')
  await expect(p.locator('.atlas-node[data-kind=train]')).toHaveCount(2)
  await p.locator('.atlas-node[data-kind=train]').filter({ hasText: second.title }).click()
  await expect(panel).toContainText('Practice feedback')
  await button(p, 'Open structure note').click()
  await expect(p).toHaveURL(new RegExp('#maps/' + second.id + '$'))
  await p.getByLabel('Show in Connections').uncheck()
  await expect(p.getByText('Structure note hidden from Connections', { exact: true })).toBeVisible()
  await p.goto('/#atlas')
  await expect(p.locator('.atlas-node[data-kind=train]')).toHaveCount(1)
  await expect(p.locator('.atlas-node[data-kind=train]')).toContainText('Paths as outlines')
  await expect(panel.getByLabel('Show Folgezettel IDs')).toBeChecked()
  await button(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(data.notes.find((n) => n.id === 'c')).toMatchObject({
    address: '1.1a',
    predecessor: 'a',
    links: [],
  })
  expect(
    data.boards?.find((b) => b.title === 'Paths as outlines')?.structure?.steps.map((s) => s.noteId),
  ).toEqual(['c', 'a', 'd'])
  expect(data.boards?.find((b) => b.id === second.id)?.structure?.steps).toEqual(second.structure!.steps)
})
test('tagged main notes are suggestions for a Topic hub until explicitly chosen', async ({
  page: p,
}) => {
  await fixture(p)
  await p.goto('/#maps')
  await button(p, 'Create Topic hub for Memory').click()
  const modal = p.getByRole('dialog')
  await expect(modal.getByRole('checkbox')).toHaveCount(4)
  await modal.getByLabel('Another response').uncheck()
  await modal.getByLabel('Familiarity can mislead').uncheck()
  await modal.getByLabel('Map title').fill('My choices')
  await modal.getByRole('button', { name: 'Create Topic hub' }).click()
  await expect(p.getByRole('heading', { name: 'My choices' })).toBeVisible()
  const step = p.getByRole('complementary', { name: 'Selected step' })
  await expect(step.getByRole('button', { name: /Linked reference entry/ })).toContainText('Marked text')
  await expect(step.getByRole('button', { name: /Linked fleeting note/ })).toContainText(
    'Unfiled thought',
  )
  await button(p, 'Add main notes').click()
  await expect(modal.locator('.map-results button')).toHaveCount(2)
  await expect(modal).not.toContainText('Unfiled thought')
  await expect(modal).not.toContainText('Marked text')
  await p.keyboard.press('Escape')
  await button(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(
    data.boards?.find((b) => b.title === 'My choices')?.structure?.steps.map((s) => s.noteId),
  ).toEqual(['a', 'b'])
})

test('discovery can narrow to one curated Topic hub without treating tags or shared sources as links', async ({
  page: p,
}) => {
  const { hub } = await fixture(p)
  await p.goto('/#discover/b')
  const list = p.getByRole('group', { name: 'Compare with' })
  await p.getByLabel('Filter connections').selectOption('all')
  await expect(list.getByRole('button')).toHaveCount(3)
  await p.getByLabel('Narrow to a Topic hub').selectOption(hub.id)
  await expect(list.getByRole('button')).toHaveCount(1)
  await expect(list).toContainText('Rereading feels easy')
  await expect(list).not.toContainText('Marked text')
  await p.getByLabel('Narrow to a Topic hub').selectOption('')
  await expect(list.getByRole('button')).toHaveCount(3)
})

test('a new branch keeps its original main note, ID and two independent citations on a phone', async ({
  page: p,
}) => {
  await fixture(p)
  await p.setViewportSize({ width: 320, height: 640 })
  await p.goto('/#notes/a')
  await button(p, 'Build on this idea').click()
  const title = 'The first sign of progress can hide a problem'
  const body = p.getByRole('textbox', { name: 'Note', exact: true })
  await p.getByLabel('Note title').fill(title)
  await body.fill('Both passages support the idea.')
  await expect(p.getByLabel('Continue from a main note')).toHaveValue('a')
  await p.getByLabel('Show Folgezettel IDs').check()
  await expect(p.getByRole('dialog')).toContainText('Next ID 1.1c')
  for (const [i, passage] of ['A passage', 'Later evidence'].entries()) {
    await button(p, 'Add source').click()
    const picker = p.getByLabel('Find a reference entry')
    await picker.fill(passage)
    await picker.press('Enter')
    await button(p, 'Cite source ' + (i + 1)).click()
  }
  await expect(body).toHaveValue('Both passages support the idea.[^1][^2]')
  expect(await p.getByRole('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  await button(p, 'Save main note').click()
  await expect(p.getByText('Main note saved', { exact: true })).toBeVisible()
  await p.reload()
  const article = p.getByRole('article')
  await expect(article.getByRole('heading', { name: title })).toBeVisible()
  await expect(article).toContainText('1.1c')
  await expect(article.locator('.source-details')).toHaveCount(2)
  await expect(article).toContainText('Continues from Rereading feels easy')
  await button(p, 'Show in Connections').click()
  await button(p, 'Original branches').click()
  await expect(p.locator('.atlas-node[aria-pressed="true"]')).toContainText('1.1c')
  await expect(p.locator('path[data-kind=branch]')).toHaveCount(1)
  await expect(p.locator('.atlas-node')).toHaveCount(2)
})

test('a second tab remembers the ID display choice even while Connections is closed', async ({
  page,
  context,
}) => {
  const modes = page.getByRole('navigation', { name: 'Study modes' })
  const toggle = (p: Page) => p.getByLabel('Show Folgezettel IDs')
  await page.goto('/#atlas')
  await expect(toggle(page)).not.toBeChecked()
  await modes.getByRole('button', { name: 'Desk', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Desk', exact: true })).toBeVisible()
  const other = await context.newPage()
  await other.goto('/#atlas')
  await toggle(other).check()
  await modes.getByRole('button', { name: 'Connections', exact: true }).click()
  await expect(toggle(page)).toBeChecked()
  await expect(page.locator('.atlas-node[data-kind=main] .node-title b').first()).toBeVisible()
  await toggle(page).uncheck()
  await expect(toggle(other)).not.toBeChecked()
  await expect(other.locator('.atlas-node[data-kind=main] .node-title b')).toHaveCount(0)
})
