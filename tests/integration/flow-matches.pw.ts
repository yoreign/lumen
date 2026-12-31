import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { blank } from '../../src/seed'
import type { Note } from '../../src/types'
import { downloadBackup } from './download'
import { expect, goToDesk, test, openWorkspace } from './harness'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const related = (p: Page) => p.getByRole('dialog', { name: 'Related main notes' })
const picker = (p: Page) => p.getByRole('combobox', { name: 'Connect with another idea' })
const thought = (p: Page) => p.getByRole('textbox', { name: 'Explain the connection' })
const paper = 'Thermal control'
const original = 'Delayed sensors can mask a temperature rise.'
const revised = 'Thermal inertia leads to overshoot.'
const question = 'What would you do with a lagging greenhouse sensor?'
const reason = 'Turning up the heat too late can take both systems past their set point.'
const note = (id: string, title: string, body: string): Note => ({
  id,
  title,
  body,
  created: 1,
  updated: 1,
  tags: [],
  links: [],
})
const ideas = [
  note('start', paper, original),
  note('roast', 'A burnt batch', 'Thermal inertia and delayed sensors caused overshoot.'),
  note('climate', 'Cloud observations', 'Delayed sensors can hide the start of a storm.'),
  note('water', 'Lake level', 'The temperature of a lake.'),
]
async function setup(p: Page, notes: Note[]) {
  const flow = {
    noteId: 'start',
    step: 3,
    title: 'Adjust the heat earlier',
    laterQuestion: question,
    first: 'Heat travels slowly.',
    draft: revised,
    started: 10,
  }
  await goToDesk(p)
  if (!(await button(p, 'Settings').isVisible())) await button(p, 'Toggle sidebar').click()
  await button(p, 'Settings').click()
  const file = await exportBackup({ ...blank(), notes, flow }, async () => {
    throw Error('Unexpected source')
  })
  await p.getByLabel('Backup file').setInputFiles({
    name: 'ideas.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await button(p, 'Restore backup').click()
  await expect(p.getByText('Backup loaded', { exact: true })).toBeVisible()
  await openWorkspace(p, 'Flow')
  await expect(p.getByRole('heading', { name: 'Build a connection' })).toBeFocused()
}

test('browses the large-library matches by keyboard and only saves the chosen link after an explanation', async ({
  page,
}) => {
  const books = [
    ...ideas,
    ...Array.from({ length: 150 }, (_, i) =>
      note('test' + i, 'Field example ' + i, 'Glacial movement.'),
    ),
  ]
  await setup(page, books)
  await page.keyboard.press('u')
  await expect(related(page)).toContainText('A burnt batch')
  await expect(related(page).locator('mark')).toHaveText(/inertia|thermal|overshoot|sensors|delayed/i)
  await page.keyboard.press('j')
  await expect(related(page)).toContainText('Cloud observations')
  await page.keyboard.press('k')
  await expect(related(page)).toContainText('A burnt batch')
  await button(page, 'By meaning').click()
  await expect(related(page)).toContainText('Similar language')
  await button(page, 'Shared words').click()
  await expect(related(page)).toContainText('A burnt batch')
  await page.keyboard.press('Escape')
  await expect(related(page)).toHaveCount(0)
  await expect(picker(page)).toHaveValue('')
  await expect(page.getByLabel('Question for later', { exact: true })).toHaveValue(question)
  await page.keyboard.press('u')
  await expect(related(page)).toContainText('A burnt batch')
  await page.keyboard.press('Enter')
  await expect(thought(page)).toBeFocused()
  await expect(picker(page)).toHaveValue('roast')
  await thought(page).press('Control+Enter')
  await expect(page.getByRole('alert')).toContainText('Explain the connection')
  await thought(page).fill(reason)
  await thought(page).press('Control+Enter')
  await expect(button(page, 'Adjust the heat earlier')).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes).toHaveLength(books.length + 1)
  expect(data.notes.find((n) => n.id === data.flow?.resultId)).toMatchObject({
    links: ['start', 'roast'],
    question,
    body: expect.stringContaining(reason),
  })
  expect(data.logs).toHaveLength(0)
})

test('a phone can inspect a second suggestion without moving an existing explanation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 650 })
  await setup(page, ideas)
  await picker(page).selectOption('roast')
  await thought(page).fill('I already explained this one.')
  await button(page, 'Find related main notes').click()
  const panel = related(page)
  await expect(panel).toContainText('A burnt batch')
  await button(page, 'Next match').click()
  await expect(panel).toContainText('Cloud observations')
  expect(await panel.evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(1)
  const report = await new AxeBuilder({ page })
    .include('dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect
    .soft(
      report.violations.map((v) => [v.id, v.nodes.slice(0, 2).map((n) => [n.target, n.failureSummary])]),
    )
    .toEqual([])
  await button(page, 'Use this note').click()
  await expect(page.getByRole('dialog')).toContainText(
    'Use this explanation for a different connection?',
  )
  await button(page, 'Cancel').click()
  await expect(picker(page)).toHaveValue('roast')
  await expect(thought(page)).toHaveValue('I already explained this one.')
})

test('no strong match leaves the keyboard path to quick save intact', async ({ page }) => {
  await setup(page, [ideas[0], ideas[3]])
  await page.keyboard.press('u')
  await expect(related(page)).toContainText('No clear matches')
  await page.keyboard.press('Control+Enter')
  await expect(related(page)).toBeVisible()
  await button(page, 'Go back').click()
  await page.keyboard.press('Control+Enter')
  await expect(button(page, 'Adjust the heat earlier')).toBeVisible()
})
