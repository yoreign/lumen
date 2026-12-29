import { downloadBackup } from './download'
import { createNote, expect, test } from './harness'

test('Flow hides the source, preserves a draft across modes and saves a linked reflection', async ({
  page,
}) => {
  await page.goto('/#notes')
  const title = 'Gate instability'
  const original = 'An unstable gate needs bracing on two axes.'
  await createNote(page, title, original)
  await page.getByRole('button', { name: 'Study in Flow' }).click()
  await expect(page.getByRole('heading', { name: /What will you remember/ })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByText(original)).toBeVisible()
  await page.keyboard.press('Space')
  const draft = page.getByRole('textbox', { name: 'Your explanation' })
  await expect(draft).toBeFocused()
  await expect(page.getByText(original)).toHaveCount(0)
  await draft.press('Control+Enter')
  await expect(page.getByRole('alert')).toContainText(/one sentence/i)
  const attempt = 'The gate needs more than one brace.'
  await draft.fill(attempt)
  const modes = page.getByRole('navigation', { name: 'Study modes' })
  await modes.getByRole('button', { name: 'Desk' }).click()
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Restore backup' })).toBeEnabled()
  await page.reload()
  await modes.getByRole('button', { name: 'Flow' }).click()
  await expect(draft).toHaveValue(attempt)
  await draft.press('Control+Enter')
  await expect(page.getByText(original)).toBeVisible()
  const revision = attempt + ' Each axis needs support.'
  await draft.fill(revision)
  await draft.press('Control+Enter')
  const connect = page.getByRole('combobox', { name: /Connect with/ })
  await connect.selectOption({ label: 'Feedback loops' })
  const reason = page.getByRole('textbox', { name: 'Explain the connection' })
  await reason.press('Control+Enter')
  await expect(page.getByRole('alert')).toContainText(/Explain the connection/i)
  const explanation = 'If looseness increases the load, it can become self-reinforcing.'
  await reason.fill(explanation)
  await reason.press('Control+Enter')
  const reflection = 'Reflection on ' + title
  await page.getByRole('button', { name: reflection }).click()
  const note = page.getByRole('article')
  await expect(note).toContainText(revision)
  await expect(note).toContainText(explanation)
  await expect(note.getByRole('heading', { name: /Linked notes .*2/ })).toBeVisible()
  await page.getByRole('button', { name: 'Show in Atlas' }).click()
  await expect(page.getByRole('heading', { name: reflection })).toBeVisible()
})

test('unsetting an optional second note keeps the current session backup readable', async ({ page }) => {
  await page.goto('/#flow')
  await page.getByRole('button', { name: /Start session/ }).click()
  await page.getByRole('button', { name: /Hide note/ }).click()
  await page
    .getByRole('textbox', { name: 'Your explanation' })
    .fill('A draft before making a connection.')
  await page.getByRole('button', { name: /Check my recall/ }).click()
  await page.getByRole('button', { name: /Connect ideas/ }).click()
  const connect = page.getByRole('combobox', { name: /Connect with/ })
  await connect.selectOption({ index: 1 })
  await expect(page.getByRole('textbox', { name: 'Explain the connection' })).toBeVisible()
  await connect.selectOption({ label: 'No second note' })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Restore backup' })).toBeEnabled()
  const backup = await downloadBackup(page)
  expect(backup.data.flow?.step).toBe(3)
  expect(backup.data.flow?.link).toBeUndefined()
  expect(backup.data.flow?.draft).toBe('A draft before making a connection.')
})
