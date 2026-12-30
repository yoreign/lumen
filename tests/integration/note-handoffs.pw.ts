import { expect, test } from './harness'

test('a full-editor recall question survives saving from the margin, even after rewriting the body', async ({
  page,
}) => {
  await page.goto('/#reader/guide-0')
  await expect(page.getByRole('button', { name: 'Select text', exact: true })).toBeVisible()
  await page.keyboard.press('m')
  const margin = page.getByRole('form', { name: 'Margin comment' })
  const body = margin.getByRole('textbox', { name: 'Margin comment', exact: true })
  await body.fill('Following a score is not the same as remembering the next measure.')
  await margin.getByRole('button', { name: 'Full editor' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Add question' }).click()
  const prompt = 'How could I test the next measure without the score?'
  await dialog.getByLabel('Recall question', { exact: true }).fill(prompt)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await body.clear()
  await expect(page.locator('#new-drafts')).toContainText('1 unfinished')
  await margin
    .getByRole('textbox', { name: 'Reference entry title' })
    .fill('Practicing without the score')
  await body.fill('Put the score away. Play, compare, and repeat.')
  await body.press('Control+Enter')
  await page.getByRole('button', { name: 'Open saved reference entry', exact: true }).click()
  const article = page.getByRole('article')
  await expect(article).toContainText(prompt)
  await page.reload()
  await expect(article).toContainText(prompt)
  await article.getByRole('button', { name: 'Create flashcard' }).click()
  await expect(dialog.getByLabel('Front', { exact: true })).toHaveValue(prompt)
})

test('a repeated search target clears an unrelated query while keeping its topic', async ({ page }) => {
  await page.goto('/#notes')
  await page
    .getByRole('complementary', { name: 'Sidebar' })
    .getByRole('button', { name: /^Memory/ })
    .click()
  const topic = page.getByRole('heading', { name: 'Memory', exact: true })
  await expect(topic).toBeVisible()
  const target = 'Retrieval practice'
  await page
    .locator('.notes-list')
    .getByRole('button', { name: /^Retrieval practice/ })
    .click()
  const title = page.getByRole('article').getByRole('heading', { level: 1 })
  await expect(title).toHaveText(target)
  await expect(page).toHaveURL(/#notes\/idea-0$/)
  const depth = await page.evaluate(() => history.length)
  const local = page.getByRole('textbox', { name: 'Search notes' })
  await local.fill('Retrieval cues')
  await expect(title).toHaveText('Retrieval cues')
  await local.blur()
  await page.keyboard.press('Control+k')
  const prompt = page.getByRole('dialog').getByRole('textbox').first()
  await prompt.fill('note: ' + target)
  await prompt.press('Enter')
  await expect(title).toHaveText(target)
  await expect(local).toHaveValue('')
  await expect(topic).toBeVisible()
  expect(await page.evaluate(() => history.length)).toBe(depth)
  await page.keyboard.press('n')
  await expect(page.getByLabel('Tags', { exact: true })).toHaveValue('Memory')
})

test('composition keys cannot accept a wiki completion until the IME has finished', async ({ page }) => {
  await page.goto('/#notes')
  await page.getByRole('button', { name: 'New main note', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  const input = dialog.getByRole('textbox', { name: 'Note', exact: true })
  const prefix = '記憶 [[Retrieval'
  await input.fill(prefix)
  const choice = dialog.locator('.selected').first()
  const first = await choice.innerText()
  const held = await input.evaluate((el) =>
    ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].map((key) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, isComposing: true }),
      ),
    ),
  )
  expect(held).toEqual([true, true, true, true])
  await expect(input).toHaveValue(prefix)
  await expect(choice).toHaveText(first)
  await expect(input).toBeFocused()
  await input.press('Enter')
  await expect(input).toHaveValue('記憶 [[' + first + ']]')
})
