import type { Page } from '@playwright/test'
import { expect, test, openWorkspace } from './harness'
import { downloadBackup } from './download'

const label = 'Coastal air'
const before = 'Why does advection fog form?'
const after = 'How does radiation fog form?'
const oldBody = 'Humid air cools over a cold surface.'
const newBody = 'The ground cools under clear skies overnight.'
const attempt = 'Air cools as it crosses a cold surface.'
const box = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const confirmation = (p: Page) => p.getByRole('dialog', { name: 'Check your reflection' })
const answer = (p: Page) => box(p, 'Your explanation')
const later = (p: Page) => box(p, 'Question for later')

async function setReference(p: Page, first: boolean) {
  await btn(p, first ? 'New main note' : 'Edit')
    .first()
    .click()
  if (first) {
    await box(p, 'Note title').fill(label)
    await btn(p, 'Add question').click()
  }
  await box(p, 'Recall question').fill(first ? before : after)
  await box(p, 'Note').fill(first ? oldBody : newBody)
  await box(p, 'Note').press('Control+Enter')
  await expect(p.getByRole('article')).toContainText(first ? before : after)
}

async function start(p: Page) {
  await btn(p, 'Study in Flow').click()
  await p.getByRole('button', { name: /Start session/ }).click()
  await p.getByRole('button', { name: /Hide note/ }).click()
  await answer(p).fill(attempt)
}

test('a new source question never replaces the prompt while recalling or silently relabels an answer', async ({
  page,
}) => {
  await page.goto('/#notes')
  await setReference(page, true)
  await start(page)
  await page.goBack()
  await setReference(page, false)
  await openWorkspace(page, 'Flow')
  await expect(answer(page)).toHaveValue(attempt)
  await expect(page.getByText(before, { exact: true })).toBeVisible()
  await expect(page.getByText(after)).toHaveCount(0)
  await expect(page.getByText(newBody)).toHaveCount(0)
  await expect(page.getByText('The starting note changed.')).toBeVisible()
  await answer(page).press('Control+Enter')
  await expect(page.getByText(newBody)).toBeVisible()
  await expect(page.getByText(after, { exact: false })).toBeVisible()
  await answer(page).press('Control+Enter')
  await expect(later(page)).toHaveValue(before)
  await btn(page, 'Settings').click()
  await expect(btn(page, 'Restore backup')).toBeEnabled()
  await page.reload()
  await expect(later(page)).toHaveValue(before)
  await later(page).press('Control+Enter')
  const dialog = confirmation(page)
  await expect(dialog).toContainText(before)
  await expect(dialog).toContainText(attempt)
  await dialog.getByText('Current note', { exact: true }).click()
  await expect(dialog).toContainText(newBody)
  await page.keyboard.press('Escape')
  await expect(later(page)).toHaveValue(before)
  await later(page).fill(after)
  await page.getByRole('button', { name: /Save reflection/ }).click()
  await dialog.getByRole('button', { name: 'Edit answer' }).click()
  await expect(answer(page)).toBeFocused()
  await expect(answer(page)).toHaveValue(attempt)
  const correction = 'The ground radiates heat at night, cooling the air above it.'
  await answer(page).fill(correction)
  await answer(page).press('Control+Enter')
  await expect(later(page)).toHaveValue(after)
  await later(page).press('Control+Enter')
  await dialog.getByRole('button', { name: 'Save reflection' }).click()
  await page.getByRole('button', { name: 'Reflection on ' + label }).click()
  await expect(page.getByRole('article')).toContainText(correction)
  await btn(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const source = data.notes.find((n) => n.title === label)
  const reflections = data.notes.filter((n) => n.title === 'Reflection on ' + label)
  expect(reflections).toHaveLength(1)
  expect(reflections[0]).toMatchObject({ question: after, body: correction, links: [source?.id] })
  expect(data.flow?.first).toBe(attempt)
  expect(data.logs).toHaveLength(0)
})

test('restoring an older reference respects an explicitly blank later cue and a phone-sized review', async ({
  page,
}) => {
  await page.goto('/#notes')
  await setReference(page, true)
  await setReference(page, false)
  await start(page)
  await answer(page).press('Control+Enter')
  await answer(page).press('Control+Enter')
  await later(page).fill('')
  await page.goBack()
  await btn(page, 'Note history').click()
  await btn(page, 'Restore version').click()
  await expect(page.getByRole('heading', { name: 'Restore version?' })).toBeVisible()
  await btn(page, 'Restore version').click()
  await expect(page.getByRole('article')).toContainText(before)
  await openWorkspace(page, 'Flow')
  await expect(later(page)).toHaveValue('')
  await page.setViewportSize({ width: 320, height: 568 })
  await later(page).press('Control+Enter')
  const dialog = confirmation(page)
  await expect(dialog).toContainText('No question will be saved.')
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await dialog.getByRole('button', { name: 'Save reflection' }).click()
  await page.getByRole('button', { name: 'Reflection on ' + label }).click()
  await expect(page.getByRole('article')).toContainText(attempt)
  await expect(page.getByRole('article').getByText('Recall question')).toHaveCount(0)
})

test('a changed title keeps the earlier generated cue and a removed citation is explicit before saving', async ({
  page,
}) => {
  await page.goto('/#notes/idea-0')
  await start(page)
  await answer(page).press('Control+Enter')
  await answer(page).press('Control+Enter')
  const cue = await later(page).inputValue()
  expect(cue).toMatch(/^Retrieval practice/)
  await page.goBack()
  await btn(page, 'Edit').first().click()
  await btn(page, 'Remove source 1').click()
  await btn(page, 'Remove from draft').click()
  await box(page, 'Note title').fill('Confidence in reading')
  await box(page, 'Note title').press('Control+Enter')
  await expect(page.getByRole('article')).toContainText('Confidence in reading')
  await openWorkspace(page, 'Flow')
  await expect(later(page)).toHaveValue(cue)
  await expect(box(page, 'Reflection title')).toHaveAttribute(
    'placeholder',
    'Reflection on Retrieval practice',
  )
  await btn(page, 'Back').click()
  await btn(page, 'Back').click()
  await expect(page.getByText('Retrieval practice', { exact: true })).toHaveCount(0)
  await btn(page, 'Title hint').click()
  await expect(page.getByText('Retrieval practice', { exact: true })).toBeVisible()
  await expect(page.getByText('Confidence in reading')).toHaveCount(0)
  await answer(page).press('Control+Enter')
  await answer(page).press('Control+Enter')
  await expect(later(page)).toHaveValue(cue)
  await later(page).press('Control+Enter')
  const dialog = confirmation(page)
  await expect(dialog).toContainText('Confidence in reading')
  await expect(dialog).toContainText('This reflection will have no book citation.')
  await dialog.getByRole('button', { name: 'Save reflection' }).click()
  await page.getByRole('button', { name: 'Reflection on Retrieval practice' }).click()
  await btn(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const result = data.notes.find((n) => n.id === data.flow?.resultId)
  expect(result).toMatchObject({ question: cue, links: ['idea-0'] })
  expect(result?.source).toBeUndefined()
})
