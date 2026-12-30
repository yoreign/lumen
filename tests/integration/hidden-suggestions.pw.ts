import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { newMap } from '../../src/maps/model'
import { blank } from '../../src/seed'
import type { Note } from '../../src/types'
import { expect, goToDesk, test } from './harness'

const answer = 'Dew changes the waxwing’s behavior'
const repeated = 'A separate claim with the same source'
const first = 'Studying a waxwing'
const other = 'Birds feeding in autumn'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })

async function start(p: Page, exercise: 'flow' | 'studio' | 'worker') {
  const note = (id: string, title: string, fields: Partial<Note> = {}): Note => ({
    id,
    title,
    body: title,
    tags: ['Birds'],
    created: 1,
    updated: 1,
    links: [],
    ...fields,
  })
  const source = { bookId: 'field', page: 4, quote: 'Dew settles before sunrise.', entryId: 'entry' }
  const page = { bookId: 'field', page: 8, quote: 'Another observation', start: 0, end: 19 }
  const notes = [
    note('b', answer, { source, body: 'The waxwing changes its morning routine.' }),
    note('duplicate', repeated, { source: page, sources: [page, source] }),
    note('a', first),
    note('c', other),
    note('entry', 'A line from a field guide', { role: 'reference', source }),
  ]
  // Exercise the background scanner as well as immediate ranking.
  if (exercise === 'worker')
    for (let i = 0; i < 130; i++) notes.push(note('extra' + i, 'Unrelated ' + i, { tags: [], body: '' }))
  const map = newMap('In the field', 'train', ['a', 'b', 'c'])
  const hub = newMap('Observations', 'hub', ['b', 'duplicate'])
  if (exercise === 'studio') {
    hub.hidden = true
    hub.recall = 'My attempt'
  }
  const flow =
    exercise === 'studio'
      ? undefined
      : {
          noteId: 'b',
          step: 1,
          started: Date.now(),
          draft: 'My explanation',
        }
  const file = await exportBackup({ ...blank(), notes, boards: [map, hub], flow }, async () => {
    throw Error('No book files expected')
  })
  await goToDesk(p)
  await button(p, 'Settings').click()
  await p.getByLabel('Backup file').setInputFiles({
    name: 'suggestions.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await button(p, 'Restore backup').click()
  await expect(p.getByText('Backup loaded', { exact: true })).toBeVisible()
  return { map, hub }
}

test('automatic suggestions skip the Flow answer and secondary citations until reveal', async ({
  page: p,
}) => {
  const { map } = await start(p, 'flow')
  await p.goto('/#notes/a')
  await expect(p.locator('.related-line')).toHaveText([other])
  await button(p, 'Find connections').click()
  const choices = p.getByRole('group', { name: 'Compare with' })
  await expect(choices.getByRole('button')).toHaveCount(1)
  await expect(choices).toContainText(other)
  await p.goto('/#maps')
  const intro = p.locator('.map-card-intro')
  await expect(intro).toHaveCount(2)
  await expect(intro.filter({ hasText: answer })).toHaveCount(0)
  await expect(intro.filter({ hasText: repeated })).toHaveCount(0)
  await p.goto('/#maps/' + map.id)
  await p.getByRole('complementary', { name: 'Selected step' }).waitFor()
  await p.keyboard.press('u')
  const possible = p.getByRole('group', { name: 'Possible links' })
  await expect(possible.getByRole('button')).toHaveCount(1)
  await expect(possible).toContainText(other)
  await p.keyboard.press('Escape')
  await p.goto('/#atlas/a')
  await p.locator('.atlas-node').first().waitFor()
  await p.keyboard.press('x')
  await expect(p.getByLabel('Compare with')).toHaveValue('c')
  await expect(button(p, 'Next pair')).toBeDisabled()
  await p.keyboard.press('Escape')
  await p.goto('/#flow')
  const response = p.getByLabel('Your explanation')
  await expect(response).toHaveValue('My explanation')
  await response.press('Control+Enter')
  await expect(p.getByText('What did you miss?')).toBeVisible()
  await p.goto('/#notes/a')
  await button(p, 'Find connections').click()
  await expect(choices).toContainText(answer)
  await expect(choices).toContainText(repeated)
})

test('automatic pairs skip concealed main notes but manual choices stay available', async ({
  page: p,
}) => {
  const { map, hub } = await start(p, 'flow')
  await p.setViewportSize({ width: 360, height: 700 })
  await p.goto('/#bridge/' + map.id)
  const left = p.getByLabel('First idea')
  const right = p.getByLabel('Second idea')
  await expect(left).toHaveValue('a')
  await expect(right).toHaveValue('c')
  await button(p, 'Next pair').click()
  await expect(left).toHaveValue('c')
  await expect(right).toHaveValue('a')
  await right.selectOption('b')
  await expect(right).toHaveValue('b')
  await p.goto('/#bridge/' + hub.id)
  await expect(left).toHaveValue('')
  await expect(right).toBeDisabled()
  await expect(button(p, 'Next pair')).toBeDisabled()
  await left.selectOption('b')
  await right.selectOption('duplicate')
  await expect(p.getByRole('textbox', { name: 'Your explanation' })).toBeVisible()
})

test('a blind Studio attempt stays out of default and shuffled Flow choices', async ({ page: p }) => {
  const { hub } = await start(p, 'studio')
  await p.goto('/#flow')
  await expect(p.locator('.flow-choice')).toContainText(first)
  await button(p, 'Shuffle').click()
  await expect(p.locator('.flow-choice')).toContainText(other)
  await p.locator('.flow-choice').click()
  await p
    .locator('.flow-list')
    .getByRole('button', { name: new RegExp(answer) })
    .click()
  await expect(p.locator('.flow-choice')).toContainText(answer)
  await p.goto('/#studio/' + hub.id)
  await expect(button(p, 'Show sources')).toBeVisible()
})

test('the background ranking and default starting note also respect concealed answers', async ({
  page: p,
}) => {
  await start(p, 'worker')
  await p.goto('/#discover')
  await expect(p.getByRole('combobox', { name: 'Starting main note' })).toHaveValue('a')
  const choices = p.getByRole('group', { name: 'Compare with' })
  await expect(choices).toContainText(other)
  await expect(choices).not.toContainText(answer)
  await expect(choices).not.toContainText(repeated)
})
