import { pdfFixture } from '../reader/fixtures'
import { expect, goToDesk, test } from './harness'

for (const type of ['note', 'card'] as const) {
  test(`${type} draft survives Escape and refresh, then Save or Cancel clears it`, async ({ page }) => {
    await goToDesk(page)
    const isNote = type === 'note'
    const dialog = page.getByRole('dialog')
    const first = dialog.getByLabel(isNote ? 'Note title' : 'Front', { exact: true })
    const second = dialog.getByLabel(isNote ? 'Note' : 'Back', { exact: true })
    const topic = dialog.getByLabel(isNote ? 'Tags' : 'Deck', { exact: true })
    const add = page.getByRole('button', { name: 'New', exact: true })
    const resume = dialog.getByRole('button', {
      name: isNote ? /^Resume main note/ : /^Resume flashcard/,
    })
    const title = 'How does a hygrometer work?'
    const text = 'It measures humidity.\nCompare dry and wet bulb temperatures.'
    await page.keyboard.press(isNote ? 'n' : 'a')
    await first.fill(title)
    await second.fill(text)
    await topic.fill('Weather')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await page.reload()
    await add.click()
    await expect(dialog.getByRole('heading', { name: 'Create' })).toBeVisible()
    await resume.click()
    await expect(first).toHaveValue(title)
    await expect(second).toHaveValue(text)
    await expect(topic).toHaveValue(isNote ? '#weather' : 'Weather')
    await page.keyboard.press('Control+Enter')
    await expect(dialog).toHaveCount(0)
    await add.click()
    await expect(dialog.getByRole('heading', { name: 'Create' })).toBeVisible()
    await expect(resume).toHaveCount(0)
    await dialog.getByRole('button', { name: isNote ? /^New main note/ : /^Create flashcard/ }).click()
    await first.fill('Discard this incomplete draft')
    await page.keyboard.press('Escape')
    await add.click()
    await expect(dialog.getByRole('heading', { name: 'Create' })).toBeVisible()
    await resume.click()
    await expect(first).toHaveValue('Discard this incomplete draft')
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.reload()
    await add.click()
    await expect(dialog.getByRole('heading', { name: 'Create' })).toBeVisible()
    await expect(resume).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await page.keyboard.press('Control+k')
    await dialog.getByRole('textbox', { name: 'Search workspace' }).fill(title)
    await expect(dialog.getByRole('button', { name: /How does a hygrometer work/ })).toHaveCount(1)
  })
}

test('production offline access supports a cold reload, EPUB reading, PDF import, and scheduled review', async ({
  context,
  page,
}) => {
  test.setTimeout(150_000)
  await goToDesk(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Enable offline access' }).click()
  await expect(page.getByText('Ready offline in this browser.')).toBeVisible({ timeout: 90_000 })
  await context.setOffline(true)
  try {
    const response = await page.reload()
    expect(response?.fromServiceWorker()).toBe(true)
    expect(await page.evaluate(() => navigator.onLine)).toBe(false)
    const daily = page.getByRole('heading', { name: /flashcards to review/ })
    const count = Number.parseInt(await daily.innerText(), 10)
    await page.getByRole('button', { name: /The Art of Memory/ }).click()
    const reader = page.getByRole('region', { name: 'Reading area' })
    await expect(reader.getByRole('heading', { name: 'Fluency and familiarity' })).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Workspace' })
    await nav.getByRole('button', { name: 'Library' }).click()
    await page.getByRole('button', { name: 'Import book', exact: true }).click()
    await page.getByLabel('Import book file').setInputFiles(pdfFixture())
    await expect(reader.locator('canvas')).toBeVisible({ timeout: 15_000 })
    await expect(reader.getByText('First page with selectable text.')).toBeVisible()
    await nav.getByRole('button', { name: 'Desk' }).click()
    await page.getByRole('button', { name: /Start review/ }).click()
    await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible()
    await page.keyboard.press('Space')
    await page.keyboard.press('4')
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    await page.keyboard.press('Escape')
    await expect(daily).toHaveText(count - 1 + ' flashcards to review')
    await page.reload()
    await expect(daily).toHaveText(count - 1 + ' flashcards to review')
    await expect(page.getByRole('button', { name: /Recall reader/ })).toBeVisible()
  } finally {
    await context.setOffline(false)
  }
})
