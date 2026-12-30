import type { Page } from '@playwright/test'
import { expect, test } from './harness'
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
  await btn(p, 'Desk').click()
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
  await btn(p, 'Desk').click()
  await expect(resume(p)).toContainText('Check · 3/4')
  await btn(p, 'New').click()
  const menu = p.getByRole('dialog')
  await expect(menu).not.toContainText(attempt)
  await menu.getByRole('button', { name: /Resume Flow/ }).click()
  await expect(answer(p)).toHaveValue(attempt)
  await btn(p, 'Desk').click()
  await p.keyboard.press('Control+k')
  const search = menu.getByRole('textbox', { name: 'Search workspace' })
  await search.fill('resume flow')
  await expect(menu.locator('.palette-row')).toHaveCount(1)
  await expect(menu.locator('.palette-row')).toContainText('Check · 3/4')
  await search.press('Enter')
  await expect(answer(p)).toHaveValue(attempt)
  await btn(p, 'End session').click()
  await menu.getByRole('button', { name: 'Discard draft' }).click()
  await btn(p, 'Desk').click()
  await expect(resume(p)).toHaveCount(0)
})

test('writing from a map and comparing a pair leave a separate individual attempt ready on return', async ({
  page: p,
}) => {
  await pause(p)
  await p.keyboard.press('g')
  await p.keyboard.press('a')
  await btn(p, 'Try sample train').click()
  await btn(p, 'Write').click()
  const draft = p.getByRole('textbox', { name: 'Your synthesis' })
  await draft.fill(synthesis)
  await btn(p, 'Flow').click()
  await expect(answer(p)).toHaveValue('')
  await answer(p).fill(pairAnswer)
  await btn(p, 'Resume individual Flow').click()
  await expect(answer(p)).toHaveValue(attempt)
  await btn(p, 'Desk').click()
  await p.reload()
  await expect(home(p)).toContainText('Continue Studio draft')
  await expect(home(p)).not.toContainText(pairAnswer)
  await expect(resume(p)).toContainText('Recall · 2/4')
  await p.setViewportSize({ width: 320, height: 650 })
  expect(await home(p).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await resume(p).click()
  await expect(answer(p)).toHaveValue(attempt)
  await btn(p, 'Desk').click()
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
