import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { seed } from '../../src/seed'
import { expect, goToDesk, test } from './harness'

test.describe.configure({ timeout: 120000 })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const modal = (p: Page) => p.getByRole('dialog')
const search = (p: Page) => modal(p).getByRole('textbox', { name: 'Search workspace' })
const chosen = (p: Page) => modal(p).locator('.palette-row.selected')
const rows = (p: Page) => modal(p).locator('.palette-row')
async function open(p: Page, term: string) {
  await p.keyboard.press('Control+k')
  await expect(search(p)).toBeFocused()
  await search(p).fill(term)
}
async function enter(p: Page, term: string) {
  await open(p, term)
  await search(p).press('Enter')
}
async function mixed(p: Page, n = 121) {
  const { data, files } = seed()
  const book = data.books[0]
  book.shelves = ['Cold landscapes']
  book.author = 'Patel'
  data.notes.push(
    ...Array.from({ length: n }, (_, i) => ({
      id: 'n-' + i,
      title: 'Study log ' + (i + 1),
      tags: [],
      body:
        'An ice sheet leaves a moraine. Review results. ' + (n > 500 ? 'field notes '.repeat(90) : ''),
      links: [],
      created: i + 1,
      updated: i + 1,
    })),
  )
  data.cards[0].back = 'Ice or sediment from a moraine.'
  data.boards![0].items[0].memo = 'Look for a moraine on this ridge.'
  data.highlights = [2, 5].map((page) => ({
    id: 'glacier-' + page,
    page,
    bookId: book.id,
    quote: 'A moraine on a ridge',
    color: 'mint',
    start: 0,
    end: 20,
  }))
  const archive = await exportBackup(data, async (id) => files[id])
  await goToDesk(p)
  await button(p, 'Settings').click()
  await p.getByLabel('Backup file').setInputFiles({
    name: 'mixed.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await button(p, 'Restore backup').click()
  await expect(button(p, 'View library')).toBeVisible()
}
test('visible workspace names and Explain a connection follow the current Atlas selection', async ({
  page: p,
}) => {
  await goToDesk(p)
  await enter(p, 'notes')
  await expect(p).toHaveURL(/#notes$/)
  await enter(p, 'Flashcards')
  await expect(p).toHaveURL(/#cards$/)
  await enter(p, 'Atlas')
  await expect(p).toHaveURL(/#atlas$/)
  const selected = p.getByRole('main').getByRole('complementary').getByRole('heading', { level: 1 })
  await expect(selected).toHaveText('Retrieval practice')
  await p.keyboard.press('j')
  await expect(selected).not.toHaveText('Retrieval practice')
  const title = await selected.innerText()
  await enter(p, '> Explain a connection')
  await expect(modal(p).locator('.pair > span').first()).toHaveText(title)
  await p.keyboard.press('Escape')
  await enter(p, 'Desk')
  await expect(p).toHaveURL(/#desk$/)
  await enter(p, 'review')
  await expect(p).toHaveURL(/#review$/)
  await expect(p.getByRole('region', { name: 'Review', exact: true })).toBeVisible()
})

test('a crowded query can reach every matching type and later pages without losing the active result', async ({
  page: p,
}) => {
  await mixed(p)
  await open(p, 'moraine')
  await expect(rows(p)).toHaveCount(40)
  await expect(modal(p).getByRole('button', { name: /Flashcard · / })).toHaveCount(1)
  await expect(modal(p).getByRole('button', { name: /Studio board/ })).toHaveCount(1)
  await expect(
    modal(p)
      .locator('.palette-list')
      .getByText(/Highlight · Section 2/),
  ).toBeVisible()
  await expect(
    modal(p)
      .locator('.palette-list')
      .getByText(/Highlight · Section 5/),
  ).toBeVisible()
  await modal(p).getByRole('button', { name: 'Highlights', exact: true }).click()
  await expect(search(p)).toHaveValue('highlight: moraine')
  await search(p).press('ArrowDown')
  await expect(chosen(p)).toContainText('Section 5')
  await expect(modal(p).getByRole('status')).toContainText('Section 5')
  await search(p).press('Shift+Enter')
  await expect(button(p, 'Back to search')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(search(p)).toBeFocused()
  await expect(chosen(p)).toContainText('Section 5')
  await search(p).press('Shift+Enter')
  await p.keyboard.press('c')
  await expect(p.getByLabel('Back', { exact: true })).toHaveValue('A moraine on a ridge')
  await expect(modal(p).locator('.lc-form-source')).toContainText('Section 5')
  await button(p, 'Cancel').click()
  await open(p, 'note: moraine')
  await expect(chosen(p)).toContainText('Study log 121')
  await search(p).press('PageDown')
  await expect(chosen(p)).toContainText('Study log 81')
  await button(p, 'Next results').click()
  await expect(chosen(p)).toContainText('Study log 41')
  await search(p).fill('book: cold patel memory')
  await expect(chosen(p)).toContainText('The Art of Memory')
  await search(p).fill('> rev')
  await expect(chosen(p)).toContainText('Start review')
  await expect(rows(p).filter({ hasText: 'Daily review plan' })).toHaveCount(1)
  await search(p).fill('review')
  await search(p).press('Enter')
  await expect(p).toHaveURL(/#review$/)
})

test('a long lookup yields to a replacement query and immediate Enter, with no stale navigation', async ({
  page: p,
}) => {
  await mixed(p, 2505)
  await open(p, 'note: Study log 1081')
  await expect(chosen(p)).toContainText('Study log 1081')
  // Send two input changes and a submit in the same task. Pending matches
  // belong only to the final query.
  await search(p).evaluate((node) => {
    const field = node as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    for (const value of ['A different rare term', 'note: Study log 2140']) {
      set.call(field, value)
      field.dispatchEvent(new InputEvent('input', { bubbles: true }))
    }
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  })
  await expect(p.getByRole('heading', { name: 'Study log 2140', exact: true })).toBeVisible()
  await expect(p).toHaveURL(/#notes\/n-2139$/)
})

test('result shortcuts can open a note in Atlas, use a quote in Flow and practice an ungraded card', async ({
  page: p,
}) => {
  await goToDesk(p)
  await open(p, 'note: Feedback loops')
  await search(p).press('Shift+Enter')
  await p.keyboard.press('m')
  await expect(p.getByRole('heading', { name: 'Feedback loops', exact: true })).toBeVisible()
  await open(p, 'darker water')
  await search(p).press('Control+Enter')
  await expect(p.getByText('1 matching page', { exact: true })).toBeVisible()
  await search(p).press('Shift+Enter')
  await p.keyboard.press('f')
  await expect(p).toHaveURL(/#flow$/)
  await expect(p.getByRole('main')).toContainText('darker water')
  await open(p, 'card: Melting ice')
  await expect(chosen(p)).toContainText('Flashcard ·')
  await search(p).press('Shift+Enter')
  await p.keyboard.press('r')
  await expect(p.getByRole('region', { name: 'Practice', exact: true })).toBeVisible()
  await p.keyboard.press('Space')
  await p.keyboard.press('3')
  await expect(p.getByText('Your review schedule is unchanged.')).toBeVisible()
})

test('narrow night search supports touch controls, keyboard announcements and IME input', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 640 })
  await goToDesk(p)
  await p.evaluate(() => (document.documentElement.dataset.appearance = 'night'))
  await button(p, 'Search workspace').click()
  await modal(p).getByLabel('Search in').selectOption('note')
  await expect(search(p)).toBeFocused()
  await expect(search(p)).toHaveValue('note: ')
  await search(p).fill('note: retrieval')
  await expect(chosen(p)).toContainText('Retrieval')
  await search(p).dispatchEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true })
  await expect(search(p)).toBeVisible()
  await expect(modal(p).getByRole('status')).toContainText('More actions available')
  const axe = () =>
    new AxeBuilder({ page: p })
      .include('dialog')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
  expect((await axe()).violations.map((v) => v.id)).toEqual([])
  await button(p, 'More actions for result 1').click()
  await expect(modal(p).getByRole('button', { name: 'Create flashcard', exact: true })).toBeFocused()
  expect((await axe()).violations.map((v) => v.id)).toEqual([])
  expect(await modal(p).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  await button(p, 'Back to search').click()
  await expect(search(p)).toHaveValue('note: retrieval')
  await button(p, 'More actions').click()
  await button(p, 'Pin to Studio').click()
  await expect(p.getByRole('region', { name: 'Selected material' })).toContainText('Retrieval')
})

const target = 'Retrieval practice'
async function chooseTarget(p: Page, key: string) {
  await open(p, 'note: ' + target)
  await search(p).press('Shift+Enter')
  await expect(button(p, 'Back to search')).toBeVisible()
  await p.keyboard.press(key)
}

test('selecting the original Flow link again honors Cancel and then switches to the requested note', async ({
  page: p,
}) => {
  await p.goto('/#flow/idea-0')
  const choice = p.locator('.flow-choice')
  await expect(choice).toContainText(target)
  const depth = await p.evaluate(() => history.length)
  await p.keyboard.press('j')
  await expect(choice).not.toContainText(target)
  await p.keyboard.press('Space')
  await expect(p.locator('.flow-reading')).toBeVisible()
  await p.keyboard.press('Space')
  const draft = p.getByRole('textbox', { name: 'Your explanation' })
  await draft.fill('My work in progress')
  await draft.blur()
  await chooseTarget(p, 'f')
  await button(p, 'Cancel').click()
  await expect(draft).toHaveValue('My work in progress')
  await draft.blur()
  await chooseTarget(p, 'f')
  await button(p, 'Discard and switch').click()
  await expect(choice).toContainText(target)
  expect(await p.evaluate(() => history.length)).toBe(depth)
  await p.keyboard.press('Space')
  await expect(p.getByRole('heading', { name: target, exact: true })).toBeVisible()
})

test('selecting the original Atlas and Notes links again restores the requested material after local browsing', async ({
  page: p,
}) => {
  await p.goto('/#atlas/idea-0')
  const heading = p.getByRole('main').getByRole('complementary').getByRole('heading', { level: 1 })
  await expect(heading).toHaveText(target)
  const depth = await p.evaluate(() => history.length)
  await p.keyboard.press('j')
  await expect(heading).not.toHaveText(target)
  await chooseTarget(p, 'm')
  await expect(heading).toHaveText(target)
  expect(await p.evaluate(() => history.length)).toBe(depth)
  await enter(p, 'note: ' + target)
  const article = p.getByRole('article').getByRole('heading', { level: 1 })
  await expect(article).toHaveText(target)
  const filter = p.getByRole('textbox', { name: 'Search notes' })
  await filter.fill('Working memory')
  await expect(article).toHaveText('Working memory')
  await filter.blur()
  await enter(p, 'note: ' + target)
  await expect(article).toHaveText(target)
  await p.goBack()
  await expect(p).toHaveURL(/#atlas\/idea-0$/)
})

test('a search during review keeps the active attempt and never layers another practice over it', async ({
  page: p,
}) => {
  await goToDesk(p)
  await enter(p, 'review')
  const session = p.getByRole('region', { name: 'Review', exact: true })
  await expect(session).toBeVisible()
  await p.keyboard.press('t')
  const answer = session.getByRole('textbox', { name: 'Your answer' })
  await answer.fill('I remember the mechanism')
  await answer.blur()
  await open(p, 'card: Melting ice')
  await search(p).press('Shift+Enter')
  await expect(button(p, 'Back to search')).toBeVisible()
  await expect(modal(p).getByText('Practice flashcard')).toHaveCount(0)
  await p.keyboard.press('Escape')
  await search(p).fill('Review')
  await expect(chosen(p)).toHaveText('Return to review')
  await search(p).press('Enter')
  await expect(answer).toHaveValue('I remember the mechanism')
})

test('New accepts its displayed shortcut and can jump to a draft on a short phone', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 500 })
  await goToDesk(p)
  await button(p, 'New').click()
  await expect(chosen(p)).toContainText('New main note')
  await p.keyboard.press('g')
  await p.keyboard.press('j')
  const thought = modal(p).getByRole('textbox', { name: 'Fleeting thought' })
  await thought.fill('Come back to this idea')
  await thought.press('Escape')
  await button(p, 'New').click()
  const jump = button(p, '1 unfinished draft')
  await expect(jump).toBeInViewport({ ratio: 1 })
  await jump.click()
  const row = modal(p).getByRole('button', { name: /Resume fleeting note/ })
  await expect(row).toBeFocused()
  await expect(row).toBeInViewport({ ratio: 1 })
  await expect(row).toContainText('Come back to this idea')
  await p.keyboard.press('Enter')
  const body = modal(p).getByRole('textbox', { name: 'Note', exact: true })
  await expect(body).toBeFocused()
  await p.keyboard.type(' tomorrow.')
  await expect(body).toHaveValue('Come back to this idea tomorrow.')
  await expect(modal(p).getByRole('textbox', { name: 'Note title' })).toHaveValue('')
})

test('phone New shows distinguishable draft names and supports both paging and motion across 40 drafts', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 631 })
  await goToDesk(p)
  await p.evaluate(() => {
    const drafts = Array.from({ length: 40 }, (_, i) => ({
      kind: 'note',
      key: 'untitled-' + i,
      draft: { title: 'Interview ' + (i + 1), body: 'First impressions' },
    }))
    sessionStorage.setItem('lumen-tab-drafts-v1', JSON.stringify(drafts))
  })
  await button(p, 'New').click()
  await expect(modal(p).getByText('Interview 1', { exact: true })).toBeVisible()
  await expect(modal(p).getByText('Interview 2', { exact: true })).toBeVisible()
  const onFirstPage = await modal(p)
    .getByRole('button', { name: /Resume main note.*Interview/ })
    .count()
  expect(onFirstPage).toBeGreaterThan(0)
  await button(p, 'Next results').click()
  await expect(chosen(p)).toBeFocused()
  await expect(chosen(p)).toContainText('Interview ' + (onFirstPage + 1))
  await p.keyboard.press('PageUp')
  await expect(chosen(p)).toBeFocused()
  await expect(chosen(p)).toContainText('New main note')
  await p.keyboard.press('ArrowUp')
  await expect(chosen(p)).toHaveText(/Interview 40/)
  await expect(chosen(p)).toBeFocused()
  await p.keyboard.press('Enter')
  await expect(modal(p).getByRole('textbox', { name: 'Note title' })).toHaveValue('Interview 40')
})

test('pending paging clamps to the same rows as a completed search and Escape backs out from the close button', async ({
  page: p,
}) => {
  await goToDesk(p)
  await p.evaluate(() => {
    const drafts = Array.from({ length: 2200 }, (_, i) => ({
      kind: 'note',
      key: 'untitled-' + i,
      draft: { title: (i < 3 ? 'Glacier ' : 'Interview ') + (i + 1) },
    }))
    sessionStorage.setItem('lumen-tab-drafts-v1', JSON.stringify(drafts))
  })
  await open(p, '')
  const instant = (term: string, key: string) =>
    search(p).evaluate(
      (node, { term, key }) => {
        const field = node as HTMLInputElement
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, term)
        field.dispatchEvent(new InputEvent('input', { bubbles: true }))
        field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      },
      { term, key },
    )
  await instant('> glac', 'PageDown')
  await expect(chosen(p)).toContainText('Glacier 3')
  await instant('> glacier', 'PageUp')
  await expect(chosen(p)).toContainText('Glacier 1')
  await search(p).fill('note: retrieval')
  await search(p).press('Shift+Enter')
  await expect(button(p, 'Back to search')).toBeVisible()
  await button(p, 'Close').focus()
  await p.keyboard.press('Escape')
  await expect(search(p)).toBeFocused()
  await expect(search(p)).toHaveValue('note: retrieval')
})
