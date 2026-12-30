import { createNote, expect, test } from './harness'
test('exact older titles stay reachable in Flow and Atlas with hundreds of related notes', async ({
  page,
}) => {
  test.setTimeout(90000)
  const title = 'Wind mixing'
  await page.goto('/#notes')
  await createNote(page, title, 'Wind mixes the warm upper layer of the lake.')
  await page.getByRole('button', { name: 'Import or export Markdown' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Markdown files').setInputFiles(
    Array.from({ length: 160 }, (_, i) => ({
      name: title + ' in lake ' + (i + 1) + '.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('Compare with [[' + title + ']].'),
    })),
  )
  await expect(dialog).toContainText('160 ready')
  await dialog.getByRole('button', { name: 'Import notes' }).click()
  await expect(page.getByRole('article').getByRole('heading', { level: 1 })).toHaveText(
    /Wind mixing in lake/,
  )
  await page.getByRole('button', { name: 'Show in Connections' }).click()
  await page.getByRole('button', { name: /Explain a connection/ }).click()
  const compare = dialog.getByRole('combobox', { name: 'Compare with' })
  expect(await compare.locator('option').count()).toBeLessThanOrEqual(61)
  const filter = dialog.getByRole('textbox', { name: 'Filter notes for Compare with' })
  await filter.fill(title)
  await filter.press('Enter')
  await expect(compare.locator('option:checked')).toHaveText(title)
  await filter.press('Escape')
  await page
    .getByRole('navigation', { name: 'Study modes' })
    .getByRole('button', { name: 'Flow' })
    .click()
  await page.locator('.flow-choice').click()
  const search = page.getByLabel('Search study material')
  await search.fill(title)
  await search.press('Enter')
  await expect(page.locator('.flow-choice')).toHaveText(title)
  await page.getByRole('button', { name: /Start session/ }).click()
  await page.getByRole('button', { name: /Hide note/ }).click()
  const notes = page.getByLabel('Your explanation')
  await notes.fill('Wind acts on the upper layers.')
  await notes.press('Control+Enter')
  await notes.press('Control+Enter')
  const connect = page.getByLabel('Filter notes for Connect with')
  await connect.fill(title + ' in lake 158')
  await connect.press('Enter')
  await expect(
    page.getByRole('combobox', { name: 'Connect with' }).locator('option:checked'),
  ).toHaveText(title + ' in lake 158')
})
