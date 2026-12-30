import type { Page } from '@playwright/test'
import { rejectWrite } from './blocked'
import { downloadBackup } from './download'
import { expect, test } from './harness'

const title = 'Living Systems'
const attempt = 'I turn the tap again before the hot water has time to reach me.'
const revision = 'The feedback takes time to arrive. I may overshoot before feeling the first change.'
const label = 'Waiting for the water to warm up'
const quote = 'A delayed response can lead to overcorrection.'
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const dialog = (p: Page) => p.getByRole('dialog')
const search = (p: Page) => field(p, 'Search saved material in this book')
const response = (p: Page) => field(p, 'Your explanation from memory')
const result = (p: Page) => p.getByRole('group', { name: /Reference, J/ })
const answer = (p: Page) => field(p, 'Note')
const noteTitle = (p: Page) => field(p, 'Note title')
const shelf = (p: Page) => field(p, 'Search books')
const start = async (p: Page) => {
  await p.goto('/#library')
  await button(p, 'Recall ' + title).click()
  await expect(response(p)).toBeFocused()
}
async function compare(p: Page, text = attempt) {
  await response(p).fill(text)
  await response(p).press('Control+Enter')
  await expect(result(p)).toBeFocused()
}
async function find(p: Page, term = 'thermostat') {
  await p.keyboard.press('/')
  await expect(search(p)).toBeFocused()
  await search(p).fill(term)
  await search(p).press('ArrowDown')
  await expect(result(p)).toBeFocused()
}
async function settings(p: Page) {
  await button(p, 'Settings').click()
  return (await downloadBackup(p)).data
}

test('book recall keeps a filtered shelf, previews the precise quote and carries one correction into Notes and cards', async ({
  page: p,
}) => {
  await p.goto('/#library')
  await expect(shelf(p)).toBeVisible()
  const before = await settings(p)
  await p.keyboard.press('Escape')
  await p.keyboard.press('/')
  await expect(shelf(p)).toBeFocused()
  await shelf(p).fill('living')
  await shelf(p).press('ArrowDown')
  const book = p.locator('#book-guide-1')
  await expect(book).toBeFocused()
  await p.keyboard.press('q')
  await expect(response(p)).toBeFocused()
  await expect(p.getByText('Delays in a system', { exact: true })).toHaveCount(0)
  await expect(p.getByText(quote, { exact: true })).toHaveCount(0)
  await compare(p)
  await expect(result(p)).toContainText('Feedback loops')
  await p.keyboard.press('j')
  await expect(result(p)).toContainText(quote)
  await p.keyboard.press('k')
  await expect(result(p)).toContainText('Feedback loops')
  await find(p, 'absent-phrase')
  await expect(result(p)).toContainText('No saved material matches')
  await p.keyboard.press('n')
  await expect(dialog(p)).toHaveCount(0)
  await find(p)
  await expect(result(p)).toContainText(quote)
  await expect(result(p)).toContainText('When a thermostat')
  await expect(p.getByText(attempt, { exact: true })).toBeVisible()
  await p.keyboard.press('Enter')
  await expect(p.getByText('Citation preview', { exact: true })).toBeVisible()
  await expect
    .poll(() =>
      p.evaluate(() => Array.from(CSS.highlights.get('reader-target') ?? [], (r) => r.toString())),
    )
    .toContain(quote)
  await p.keyboard.press('Escape')
  await expect(result(p)).toBeFocused()
  await expect(search(p)).toHaveValue('thermostat')
  await expect(p.getByText(attempt, { exact: true })).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(search(p)).toHaveValue('')
  await expect(result(p)).toContainText(quote)
  await p.keyboard.press('n')
  await expect(answer(p)).toHaveValue(attempt)
  await button(p, 'Cancel').click()
  await expect(result(p)).toBeFocused()
  await expect(p.getByText(attempt, { exact: true })).toBeVisible()
  await p.keyboard.press('n')
  await expect(answer(p)).toHaveValue(attempt)
  await p.keyboard.press('Escape')
  await expect(p.getByRole('heading', { name: 'Your correction is in New' })).toBeVisible()
  await p.keyboard.press('n')
  await expect(noteTitle(p)).toHaveValue('')
  await expect(dialog(p)).toContainText(quote)
  await expect(dialog(p)).toContainText('Delays in a system')
  await noteTitle(p).fill(label)
  await answer(p).fill(revision)
  await p.keyboard.press('Escape')
  await expect(dialog(p)).toHaveCount(0)
  await p.keyboard.press('n')
  await expect(answer(p)).toHaveValue(revision)
  await p.keyboard.press('Control+Enter')
  await expect(book).toBeFocused()
  await expect(shelf(p)).toHaveValue('living')
  await p.keyboard.press('b')
  const notebook = p.getByRole('region', { name: 'Reference note' })
  await notebook.getByRole('button', { name: /^Main notes/ }).click()
  await expect(notebook).toContainText(label)
  await p.keyboard.press('Escape')
  await expect(notebook).toHaveCount(0)
  await p.keyboard.press('g')
  await p.keyboard.press('o')
  await expect(p.getByRole('article')).toContainText(revision)
  await p.keyboard.press('c')
  await p.getByLabel('Use for this flashcard').selectOption('note')
  await expect(field(p, 'Back')).toHaveValue(revision)
  await button(p, 'Cancel').click()
  const data = await settings(p)
  const correction = data.notes.find((n) => n.title === label)
  expect(correction).toMatchObject({
    source: { bookId: 'guide-1', page: 2, quote },
    body: revision,
    links: ['idea-6'],
    tags: ['Systems'],
  })
  expect(data.books).toEqual(before.books)
  expect(data.cards).toEqual(before.cards)
  expect(data.logs).toEqual(before.logs)
  // Saving a correction also files its previously unmarked passage in the
  // book's reference note. The flashcard draft was cancelled.
  expect(data.notes).toHaveLength(before.notes.length + 2)
  expect(data.notes.find((n) => n.id === correction?.source?.entryId)).toMatchObject({
    role: 'reference',
    source: correction?.source,
    body: '',
  })
})

test('resume book recall keeps an unfinished answer out of the backup, URL and browser history', async ({
  page: p,
}) => {
  await start(p)
  const one = 'The word j is not a command here. / q n'
  await response(p).pressSequentially(one)
  await expect(response(p)).toHaveValue(one)
  await response(p).press('Escape')
  await expect(shelf(p)).toBeVisible()
  const before = await settings(p)
  expect(JSON.stringify(before)).not.toContain(one)
  await p.keyboard.press('Escape')
  await button(p, 'New').click()
  await p.getByRole('button', { name: /Resume book recall/ }).click()
  await expect(response(p)).toHaveValue(one)
  await compare(p, one)
  await find(p)
  await p.reload()
  await expect(result(p)).toBeFocused()
  await expect(search(p)).toHaveValue('thermostat')
  await expect(p.getByText(one, { exact: true })).toBeVisible()
  expect(await p.evaluate(() => JSON.stringify([location.href, history.state]))).not.toMatch(
    /thermostat|command/,
  )
  await button(p, 'Finish without saving').click()
  await expect(shelf(p)).toBeVisible()
  await button(p, 'New').click()
  await expect(p.getByRole('button', { name: /Resume book recall/ })).toHaveCount(0)
  await p.keyboard.press('Escape')
  expect(await settings(p)).toEqual(before)
})

test('removing a paused reference keeps the attempt and requires an explicit replacement', async ({
  page: p,
}) => {
  await start(p)
  await compare(p)
  await find(p)
  await expect(result(p)).toContainText(quote)
  await p.goBack()
  await expect(shelf(p)).toBeVisible()
  await p.goto('/#notes/idea-6')
  const note = p.getByRole('article')
  await expect(note).toContainText(quote)
  await note.getByRole('button', { name: 'Edit', exact: true }).click()
  await button(p, 'Remove source 1').click()
  await button(p, 'Remove from draft').click()
  await noteTitle(p).press('Control+Enter')
  await expect(dialog(p)).toHaveCount(0)
  await expect(note).not.toContainText(quote)

  await button(p, 'New').click()
  await p.getByRole('button', { name: /Resume book recall/ }).click()
  await expect(result(p)).toBeFocused()
  await expect(search(p)).toHaveValue('thermostat')
  await expect(result(p).getByRole('status')).toContainText('Your reference changed or is unavailable')
  await expect(p.getByText(attempt, { exact: true })).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(search(p)).toHaveValue('')
  await p.keyboard.press('n')
  await expect(dialog(p)).toHaveCount(0)
  await button(p, 'Show first match').click()
  await expect(result(p)).toBeFocused()
  await expect(result(p)).toContainText('Feedback loops')
  await p.keyboard.press('n')
  await expect(answer(p)).toHaveValue(attempt)
  await expect(dialog(p)).toContainText('In a feedback loop, the result of an action')
})

test('leaving recall returns focus to the book below the fold in a sorted phone library', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 568 })
  await p.goto('/#library')
  const order = p.getByRole('combobox', { name: 'Sort books' })
  await order.selectOption('Position')
  const book = p.locator('#book-guide-1')
  await expect(book).toHaveAccessibleName(/Living Systems/)
  await expect(book).not.toBeInViewport()
  await button(p, 'Recall ' + title).click()
  await expect(response(p)).toBeFocused()
  await response(p).press('Escape')
  await expect(order).toHaveValue('Position')
  await expect(book).toBeFocused()
  await expect(book).toBeInViewport({ ratio: 0.95 })
})

test('a failed correction and the next attempt on the same book recover independently', async ({
  page: p,
}) => {
  await start(p)
  await compare(p)
  await find(p)
  await p.keyboard.press('n')
  await noteTitle(p).fill(label)
  await answer(p).fill(revision)
  await rejectWrite(p, 'notes')
  await p.keyboard.press('Control+Enter')
  await expect(button(p, 'Retry')).toBeVisible()
  await button(p, 'Recall ' + title).click()
  await expect(response(p)).toHaveValue('')
  const second = 'Emptying a bath with a blocked drain.'
  await response(p).fill(second)
  p.once('dialog', (d) => d.accept())
  await p.reload({ waitUntil: 'commit' })
  await expect(response(p)).toHaveValue(second)
  await button(p, 'New').click()
  await p.getByRole('button', { name: /Resume main note/ }).click()
  await expect(noteTitle(p)).toHaveValue(label)
  await expect(answer(p)).toHaveValue(revision)
  await expect(dialog(p)).toContainText(quote)
  await p.keyboard.press('Control+Enter')
  await expect(p.getByText('Main note saved', { exact: true })).toBeVisible()
  await expect(response(p)).toHaveValue(second)
  await button(p, 'Finish without saving').click()
  const saved = await settings(p)
  expect(saved.notes.filter((n) => n.title === label)).toHaveLength(1)
  expect(JSON.stringify(saved)).not.toContain(second)
})

test('pending one-day material stays out of a phone comparison after a long answer', async ({
  page: p,
}) => {
  await p.goto('/#notes/idea-6')
  await expect(p.getByRole('article')).toBeVisible()
  await p.keyboard.press('q')
  await field(p, 'Question').fill('What happens if feedback is late?')
  await field(p, 'Reference answer').fill(quote)
  await p.getByRole('radio', { name: 'Likely', exact: true }).check()
  await p.keyboard.press('Control+Enter')
  await expect(dialog(p)).toContainText('Prediction saved')
  await p.keyboard.press('Escape')
  const before = await settings(p)
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 320, height: 568 })
  await start(p)
  await expect(p.getByText(/one-day check is open/)).toBeVisible()
  await compare(p, Array(25).fill('Would this work for a car?').join('\n'))
  const first = result(p).getByText('Feedback loops', { exact: true })
  await expect(first).toBeInViewport()
  await p.keyboard.press('j')
  await expect(result(p)).not.toContainText('thermostat')
  await expect(result(p)).not.toContainText(quote)
  await expect(result(p).getByRole('heading')).toBeInViewport()
  await find(p)
  await expect(result(p)).toContainText('No saved material matches')
  expect(await p.locator('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(
    1,
  )
  await button(p, 'Finish without saving').click()
  await expect(shelf(p)).toBeVisible()
  await p.setViewportSize({ width: 1280, height: 800 })
  const after = await settings(p)
  expect(after.forecast).toEqual(before.forecast)
  expect(after.cards).toEqual(before.cards)
  expect(after.logs).toEqual(before.logs)
})
