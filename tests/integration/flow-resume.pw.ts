import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { blank } from '../../src/seed'
import { deleteNote } from '../../src/versions'
import { expect, goToDesk, test } from './harness'
import { downloadBackup } from './download'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const answer = (p: Page) => p.getByRole('textbox', { name: 'Your explanation' })
const home = (p: Page) => p.getByRole('region', { name: 'Continue thinking' })
const resume = (p: Page) => home(p).getByRole('button', { name: /Resume Flow/ })
const attempt = 'Try explaining a long proof without its sequence of headings.'
const pairAnswer = 'The smoother the reading, the more I need a test with the book closed.'
const synthesis = 'Fluency can mask which steps of a proof I can reconstruct.'
async function pause(p: Page) {
  await p.goto('/#flow/idea-0')
  await p.getByRole('button', { name: /Start session/ }).click()
  await btn(p, 'Apply it').click()
  await p.getByRole('button', { name: /Hide note/ }).click()
  await answer(p).fill(attempt)
  await p.getByRole('navigation', { name: 'Study modes' }).getByRole('button', { name: 'Desk' }).click()
  await expect(resume(p)).toContainText('Recall · 2/4')
  await expect(home(p)).not.toContainText(attempt)
}

test('Home, New and search can resume an individual attempt without showing its text', async ({
  page: p,
}) => {
  await pause(p)
  await p.reload()
  await expect(resume(p)).toBeVisible()
  await resume(p).click()
  await expect(answer(p)).toHaveValue(attempt)
  await expect(p.locator('.flow-question')).toContainText('Where could you use this idea?')
  await answer(p).press('Control+Enter')
  await expect(p.getByText('What did you miss?')).toBeVisible()
  await p.getByRole('navigation', { name: 'Study modes' }).getByRole('button', { name: 'Desk' }).click()
  await expect(resume(p)).toContainText('Check · 3/4')
  await btn(p, 'New').click()
  const menu = p.getByRole('dialog')
  await expect(menu).not.toContainText(attempt)
  await menu.getByRole('button', { name: /Resume Flow/ }).click()
  await expect(answer(p)).toHaveValue(attempt)
  await p.getByRole('navigation', { name: 'Study modes' }).getByRole('button', { name: 'Desk' }).click()
  await p.keyboard.press('Control+k')
  const search = menu.getByRole('textbox', { name: 'Search workspace' })
  await search.fill('resume flow')
  await expect(menu.locator('.palette-row')).toHaveCount(1)
  await expect(menu.locator('.palette-row')).toContainText('Check · 3/4')
  await search.press('Enter')
  await expect(answer(p)).toHaveValue(attempt)
  await btn(p, 'End session').click()
  await menu.getByRole('button', { name: 'Discard draft' }).click()
  await p.getByRole('navigation', { name: 'Study modes' }).getByRole('button', { name: 'Desk' }).click()
  await expect(resume(p)).toHaveCount(0)
})

test('writing from a map and comparing a pair leave a separate individual attempt ready on return', async ({
  page: p,
}) => {
  await pause(p)
  await p.keyboard.press('g')
  await p.keyboard.press('a')
  await btn(p, 'Add sample structure note').click()
  await btn(p, 'Write').click()
  const draft = p.getByRole('textbox', { name: 'Your synthesis' })
  await draft.fill(synthesis)
  await btn(p, 'Flow').click()
  await expect(answer(p)).toHaveValue('')
  await answer(p).fill(pairAnswer)
  await btn(p, 'Resume individual Flow').click()
  await expect(answer(p)).toHaveValue(attempt)
  await p.getByRole('navigation', { name: 'Study modes' }).getByRole('button', { name: 'Desk' }).click()
  await p.reload()
  await expect(home(p)).toContainText('Continue Studio draft')
  await expect(home(p)).not.toContainText(pairAnswer)
  await expect(resume(p)).toContainText('Recall · 2/4')
  await p.setViewportSize({ width: 320, height: 650 })
  expect(await home(p).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await resume(p).click()
  await expect(answer(p)).toHaveValue(attempt)
  await p.getByRole('navigation', { name: 'Study modes' }).getByRole('button', { name: 'Desk' }).click()
  await btn(p, 'Continue Studio draft').click()
  await expect(draft).toHaveValue(synthesis)
  await btn(p, 'Flow').click()
  await expect(answer(p)).toHaveValue(pairAnswer)
  await expect(btn(p, 'Resume individual Flow')).toBeVisible()
  expect(
    await p.locator('.bridge-nav').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
  await p.setViewportSize({ width: 1280, height: 780 })
  await btn(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(data.flow).toMatchObject({ step: 1, noteId: 'idea-0', draft: attempt, prompt: 'apply' })
  expect(data.boards?.find((b) => b.id === 'sample-train')?.draft).toBe(synthesis)
  expect(data.logs).toEqual([])
})

test('a missing source cannot attach recovered writing to a different note with the same title', async ({
  page: p,
}) => {
  const source = {
    id: 'wave',
    title: 'Period',
    body: 'Time for a cycle.',
    tags: [],
    links: [],
    created: 1,
    updated: 2,
  }
  const other = { ...source, id: 'axis', title: 'Time axis', body: 'Time runs horizontally.' }
  const decoy = { ...source, id: 'dot', body: 'A mark at the end of a sentence.', updated: 4 }
  const flow = {
    step: 3,
    started: 3,
    noteId: source.id,
    title: 'Measuring a wave',
    draft: 'Measure the time between consecutive peaks.',
    first: 'Look for the highest point.',
    laterQuestion: 'How far apart in time are the peaks?',
    link: other.id,
    rationale: 'Read along the horizontal axis.',
  }
  const removed = deleteNote({ ...blank(), notes: [source, other] }, source.id)
  const archive = await exportBackup({ ...removed, notes: [other, decoy], flow }, async () => new Blob())
  await goToDesk(p)
  await btn(p, 'Settings').click()
  await p.getByLabel('Backup file').setInputFiles({
    name: 'missing-source.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await expect(p.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await btn(p, 'Restore backup').click()
  await resume(p).click()
  const missing = p.getByRole('heading', { name: 'The starting note is missing.' })
  await expect(missing).toBeVisible()
  await expect(btn(p, 'Note history')).toBeVisible()
  await expect(p.getByRole('button', { name: /Save reflection/ })).toHaveCount(0)
  await p.keyboard.press('Control+Enter')
  await btn(p, 'Open writing as a new note').click()
  const field = (name: string) => p.getByRole('textbox', { name, exact: true })
  const body = [flow.draft, flow.rationale, 'First attempt\n' + flow.first].join('\n\n')
  await expect(field('Note title')).toHaveValue(flow.title)
  await expect(field('Recall question')).toHaveValue(flow.laterQuestion)
  await expect(field('Note')).toHaveValue(body)
  await field('Note').press('Control+Enter')
  await expect(btn(p, 'Open saved main note')).toBeVisible()
  await p.reload()
  await expect(missing).toBeVisible()
  await btn(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(data.flow).toEqual(flow)
  expect(data.notes).toHaveLength(3)
  expect(data.notes.find((n) => n.id === decoy.id)).toEqual({ ...decoy, address: '2.1' })
  const recovered = data.notes.find((n) => n.title === flow.title)
  expect(recovered).toMatchObject({ body, question: flow.laterQuestion, links: [] })
  expect(recovered?.source).toBeUndefined()
})
