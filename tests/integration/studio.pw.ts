import type { Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, goToDesk, openWorkspace } from './harness'
import { downloadBackup } from './download'
import { withBlockedWrite } from './blocked'
import { pdfFixture } from '../reader/fixtures'
import { indexNotes } from '../../src/links'
import { exportBackup } from '../../src/backup'
import { seed } from '../../src/seed'
import { publish } from '../../src/studio/model'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const title = 'What makes a memory last?'
const writer = (p: Page) => p.getByRole('textbox', { name: 'Your synthesis' })
const dialog = (p: Page) => p.getByRole('dialog')
async function open(p: Page) {
  await goToDesk(p)
  await p.keyboard.press('g')
  await p.keyboard.press('s')
  await expect(p.getByRole('heading', { name: title })).toBeVisible()
}
async function axe(p: Page) {
  const report = await new AxeBuilder({ page: p })
    .include('dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    report.violations
      .filter((v) => v.impact === 'critical' || v.impact === 'serious')
      .map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([])
}

test('Studio keyboard and pointer organization survives guarded edits, dismissal and reload', async ({
  page,
}) => {
  await open(page)
  const lanes = (name: string) => page.getByRole('region', { name, exact: true })
  const which = (name: string) => page.locator('.studio-item').filter({ hasText: name })
  const item = which('Retrieval practice')
  await page.keyboard.press('j')
  await expect(item).toBeFocused()
  await page.keyboard.press('Shift+ArrowRight')
  await expect(lanes('Complicates').locator('.studio-item').last()).toHaveText(/Retrieval practice/)
  await expect(item).toBeFocused()
  await page.keyboard.press('Shift+ArrowUp')
  await expect(lanes('Complicates').locator('.studio-item').nth(1)).toHaveText(/Retrieval practice/)
  await item.press('Enter')
  const memo = dialog(page).getByLabel('Why it matters')
  const claim = 'Repeated retrieval is not enough if the answer goes unchecked.'
  await memo.fill(claim)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Discard changes')).toBeVisible()
  await button(page, 'Keep editing').click()
  await expect(memo).toHaveValue(claim)
  await button(page, 'Remove from board').click()
  await button(page, 'Keep editing').click()
  await expect(memo).toHaveValue(claim)
  await memo.press('Control+Enter')
  await expect(item).toContainText(claim)
  await which('The spacing effect').dragTo(which('Feedback loops'))
  await expect(lanes('Open questions').locator('.studio-item').nth(1)).toHaveText(/The spacing effect/)
  await item.click()
  await memo.fill('An accidental change')
  await page.mouse.click(5, 8)
  await expect(button(page, 'Discard changes')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(memo).toHaveValue('An accidental change')
  await page.keyboard.press('Escape')
  await button(page, 'Discard changes').click()
  await expect(item).toContainText(claim)
  await page.reload()
  await expect(lanes('Complicates').locator('.studio-item').nth(1)).toContainText(claim)
  await expect(lanes('Open questions').locator('.studio-item').nth(1)).toHaveText(/The spacing effect/)
  await page.keyboard.press('/')
  const query = dialog(page).getByRole('textbox', { name: 'Find material' })
  await query.fill('Retrieval cues')
  await query.press('Enter')
  await expect(lanes('Supports').locator('.studio-item')).toHaveText(/Retrieval cues/)
})

test('Studio in a narrow window separates prior writing and recall, publishes a linked synthesis and a graded question', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page)
  const draft = 'My earlier account with evidence.'
  const attempt = 'Recall improves with spacing.'
  const corrected = 'Space attempts at reconstructing the idea. Check each one against the source.'
  await page.keyboard.press('w')
  await expect(writer(page)).toBeFocused()
  await writer(page).fill(draft)
  await writer(page).press('Escape')
  await page.keyboard.press('Space')
  await expect(page.locator('.studio-item')).toHaveCount(0)
  await expect(writer(page)).toHaveValue('')
  await expect(writer(page)).toBeFocused()
  await expect(writer(page)).toHaveAccessibleDescription(title)
  const nearby = page.getByRole('region', { name: 'Synthesis' }).getByText(title, { exact: true })
  await expect(nearby).toBeInViewport({ ratio: 1 })
  await expect(writer(page)).toBeInViewport({ ratio: 0.9 })
  const savedHere = page.getByRole('region', { name: 'Synthesis' }).getByText('Saved locally')
  await withBlockedWrite(page, async () => {
    await writer(page).fill(attempt)
    await expect(savedHere).toHaveCount(0)
    await expect(page.locator('.studio-words')).toContainText('Saving…')
  })
  await expect(savedHere).toBeVisible()
  for (const label of ['Show sources', 'Write', 'Check against sources'])
    await expect(button(page, label)).toBeInViewport({ ratio: 0.99 })
  await page.reload()
  await expect(writer(page)).toHaveValue(attempt)
  await writer(page).press('Control+Enter')
  await expect(button(page, 'Hide sources')).toBeInViewport()
  await expect(writer(page)).toHaveValue(draft)
  await page.getByText('Compare with first attempt').click()
  await button(page, 'Append attempt to draft').click()
  await expect(writer(page)).toHaveValue(draft + '\n\n' + attempt)
  await writer(page).fill(corrected)
  await writer(page).press('Control+Enter')
  await expect(dialog(page).getByRole('heading', { name: 'Save synthesis' })).toBeVisible()
  await axe(page)
  await expect
    .poll(() => dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  await dialog(page).getByLabel('Main note title').press('Control+Enter')
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Linked notes · 5' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Unlink Retrieval practice' })).toHaveCount(0)
  await button(page, 'Show in Connections').click()
  await expect(page).toHaveURL(/#atlas\//)
  await expect(button(page, title)).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('g')
  await page.keyboard.press('s')
  await expect(button(page, 'Open saved synthesis')).toBeVisible()
  await page.setViewportSize({ width: 1300, height: 860 })
  await button(page, 'Settings').click()
  const saved = await downloadBackup(page)
  const board = saved.data.boards![0]
  const result = saved.data.notes.find((n) => n.id === board.resultId)!
  expect(board).toMatchObject({ first: attempt, last: attempt, draft: corrected })
  expect(indexNotes(saved.data.notes).outgoing.get(result.id)).toHaveLength(5)
  expect(saved.data.cards.at(-1)).toMatchObject({
    deck: 'Synthesis',
    front: title,
    back: corrected,
    noteId: result.id,
  })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k')
  const query = dialog(page).getByRole('textbox', { name: 'Search workspace' })
  await query.fill('makes a memory last')
  await dialog(page)
    .getByRole('button', { name: /Studio board/ })
    .click()
  await expect(writer(page)).toHaveValue(corrected)
})

test('a first PDF passage becomes evidence, cited note and synthesis, survives backup and returns to its origin', async ({
  page,
}) => {
  test.setTimeout(100000)
  await goToDesk(page)
  await button(page, 'Settings').click()
  await button(page, 'Remove examples').click()
  await button(page, 'Remove examples').click()
  await button(page, 'Studio').click()
  await expect(button(page, 'Create a board')).toBeVisible()
  await page.keyboard.press('g')
  await page.keyboard.press('l')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(pdfFixture())
  const quote = 'First page with selectable text.'
  const area = page.getByRole('region', { name: 'Reading area' })
  await expect(area.getByText(quote)).toBeVisible()
  await page.keyboard.press('s')
  await expect(button(page, 'Add to Studio')).toBeVisible()
  await page.keyboard.press('p')
  const research = 'What makes a PDF searchable?'
  const question = dialog(page).getByLabel('Research question')
  await question.fill(research)
  await dialog(page).getByLabel('Why it matters').fill('This source has text.')
  await dialog(page).getByLabel('Open the board after adding').check()
  await button(page, 'Add to board').click()
  await expect(page.getByRole('heading', { name: research })).toBeVisible()
  await button(page, 'Add to Open questions').click()
  await dialog(page).getByLabel('Idea or question').fill('What would a scan require?')
  await button(page, 'Add idea').click()
  await writer(page).fill('A text layer makes the words addressable.')
  await button(page, 'Save synthesis').click()
  await expect(dialog(page)).toContainText('1 passage will become a new reference entry')
  await button(page, 'Save main note and flashcard').click()
  await expect(page.getByRole('heading', { name: 'Linked notes · 1' })).toBeVisible()
  await button(page, 'Settings').click()
  const saved = await downloadBackup(page)
  expect(saved.data.notes).toHaveLength(2)
  expect(saved.data.notes[0].source).toMatchObject({ quote, bookId: saved.data.books[0].id, page: 1 })
  expect(saved.data.boards![0].items).toHaveLength(2)
  await page.keyboard.press('Escape')
  await button(page, 'Studio').click()
  await button(page, 'Edit board').click()
  await button(page, 'Delete board').click()
  await button(page, 'Delete board').click()
  await expect(button(page, 'Create a board')).toBeVisible()
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles(saved.file)
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.reload()
  await button(page, 'Studio').click()
  await expect(button(page, 'Open saved synthesis')).toBeVisible()
  await page.locator('.studio-item').filter({ hasText: quote }).click()
  await button(page, 'Read in context').click()
  await expect(area.getByText(quote)).toBeVisible()
  await openWorkspace(page, 'Desk')
  await page.getByRole('button', { name: /^Start review/ }).click()
  await expect(page.getByRole('heading', { name: research })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByText('A text layer makes the words addressable.').first()).toBeVisible()
  await page.keyboard.press('3')
  await expect(page.getByRole('heading', { name: research })).toHaveCount(0)
})

test('a reader can add material from a second tab while the board stays open', async ({
  page,
  context,
}) => {
  await open(page)
  const other = await context.newPage()
  try {
    await other.goto('/#notes/idea-2')
    await expect(other.getByRole('heading', { name: 'Retrieval cues' })).toBeVisible()
    await other.keyboard.press('p')
    await button(other, 'Complicates').click()
    await button(other, 'Add to board').click()
    await expect(other.getByText('Added to Studio')).toBeVisible()
    await page.bringToFront()
    await expect(page.locator('.studio-item').filter({ hasText: 'Retrieval cues' })).toBeVisible()
    await writer(page).fill('My next synthesis')
    await expect(page.locator('.storage-error')).toHaveCount(0)
    await page.reload()
    await expect(writer(page)).toHaveValue('My next synthesis')
    await expect(page.locator('.studio-item')).toHaveCount(7)
  } finally {
    await other.close()
  }
})

test('Study material from the keyboard can be renamed, filtered and removed on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 810 })
  await open(page)
  await button(page, 'New board').click()
  await dialog(page).getByLabel('Research question').fill('Can a delay change a system?')
  await button(page, 'Create board').click()
  await button(page, 'Add material').click()
  await axe(page)
  const search = dialog(page).getByRole('textbox', { name: 'Find material' })
  await search.fill('Feedback loops')
  await search.press('Enter')
  await button(page, 'Edit board').click()
  await dialog(page).getByLabel('Research question').fill('How do loops change systems?')
  await button(page, 'Save changes').click()
  await expect(page.getByRole('heading', { name: 'How do loops change systems?' })).toBeVisible()
  await page.locator('.studio-item').click()
  await button(page, 'Complicates').click()
  await button(page, 'Save changes').click()
  await expect(page.getByRole('region', { name: 'Complicates' })).toContainText('Feedback loops')
  await page.locator('.studio-item').click()
  await button(page, 'Remove from board').click()
  await button(page, 'Remove item').click()
  await expect(page.locator('.studio-item')).toHaveCount(0)
  await button(page, 'My boards').click()
  await dialog(page)
    .getByRole('button', { name: /What makes a memory last/ })
    .click()
  await expect(page.locator('.studio-item')).toHaveCount(6)
})
test('adding a reference mid-thought keeps the unfinished idea in the same dialog', async ({ page }) => {
  await open(page)
  await button(page, 'Add material').click()
  await button(page, 'Own idea').click()
  const idea = dialog(page).getByLabel('Idea or question')
  await idea.fill('Is a test-day cue enough?')
  await dialog(page).getByLabel('Details').fill('What is the baseline?')
  await dialog(page).getByRole('button', { name: 'Main notes', exact: true }).click()
  await dialog(page)
    .getByRole('button', { name: /Retrieval cues/ })
    .click()
  await expect(idea).toHaveValue('Is a test-day cue enough?')
  await expect(dialog(page).getByLabel('Details')).toHaveValue('What is the baseline?')
  await button(page, 'Add idea').click()
  await expect(page.locator('.studio-item')).toHaveCount(8)
})

test('a published board opens its note, keeps direct edits and creates another version only on request', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await open(page)
  const response = 'Recall a claim, then check it.'
  const article = page.getByRole('article')
  await writer(page).fill(response)
  await button(page, 'Save synthesis').click()
  await button(page, 'Save main note and flashcard').click()
  await expect(article).toContainText(response)
  const original = page.url()
  await button(page, 'Studio').click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(button(page, 'Open saved synthesis')).toBeVisible()
  await expect(button(page, 'Save synthesis')).toHaveCount(0)
  await expect(button(page, 'Save new version')).toHaveCount(0)
  await writer(page).press('Control+Enter')
  await expect(page).toHaveURL(original)

  const direct = 'Changed independently in Notes.'
  await button(page, 'Edit').click()
  const body = dialog(page).getByRole('textbox', { name: 'Note', exact: true })
  await body.fill(direct)
  await body.press('Control+Enter')
  await expect(article).toContainText(direct)
  await button(page, 'Studio').click()
  await expect(writer(page)).toHaveValue(response)
  await button(page, 'Open saved synthesis').click()
  await expect(page).toHaveURL(original)
  await expect(article).toContainText(direct)
  await button(page, 'Studio').click()
  await page.locator('.studio-item').first().click()
  const memo = 'A counterexample matters.'
  await dialog(page).getByLabel('Why it matters').fill(memo)
  await button(page, 'Save changes').click()
  await button(page, 'Save new version').click()
  const make = dialog(page).getByRole('checkbox', { name: 'Also create a flashcard' })
  await expect(make).not.toBeChecked()
  await expect(dialog(page).getByLabel('Main note title')).toHaveValue(title + ' (2)')
  await make.check()
  await expect(dialog(page)).toContainText('already exist in Synthesis')
  await expect(button(page, 'Save main note and flashcard')).toBeDisabled()
  await make.uncheck()
  await button(page, 'Save main note').click()
  await expect(article).toContainText(memo)
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  // Tags are canonical lowercase. Deck names keep their display case.
  const versions = data.notes.filter((n) => n.tags.includes('synthesis'))
  expect(versions.map((n) => n.title)).toEqual([title, title + ' (2)'])
  expect(versions[0].body).toBe(direct)
  expect(data.cards.filter((c) => c.deck === 'Synthesis')).toMatchObject([
    { noteId: versions[0].id, back: response },
  ])
  expect(data.boards![0].resultId).toBe(versions[1].id)
  await page.keyboard.press('Escape')
  const topic = page
    .getByRole('complementary', { name: 'Sidebar' })
    .getByRole('button', { name: /^synthesis\s*2$/i })
  await topic.click()
  await expect(topic).toHaveAttribute('aria-current', 'page')
  for (const note of versions)
    await expect(page.locator('.notes-list').getByText(note.title, { exact: true })).toBeVisible()
})

test('a failed synthesis stays available for retry without claiming success or scheduling twice', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await open(page)
  const draft = 'An answer that has to survive a failed save.'
  await writer(page).fill(draft)
  await button(page, 'Settings').click()
  await expect(button(page, 'Restore backup')).toBeEnabled()
  await page.keyboard.press('Escape')
  await button(page, 'Save synthesis').click()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      // Reject the board block after both the note and card are queued.
      if (this.name === 'parts' && Array.isArray(key) && key[0] === 'boards') {
        IDBObjectStore.prototype.put = put
        throw new DOMException('No room for this board.', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
  await button(page, 'Save main note and flashcard').click()
  await expect(page.getByRole('alert')).toContainText('Couldn’t save.')
  await expect(page.getByText('Main note and flashcard saved', { exact: true })).toHaveCount(0)
  await button(page, 'Studio').click()
  await expect(page.getByText('Changes not saved', { exact: true })).toBeVisible()
  await expect(button(page, 'Open synthesis')).toBeVisible()
  await expect(button(page, 'Save synthesis')).toHaveCount(0)
  await button(page, 'Retry').click()
  await expect(button(page, 'Open saved synthesis')).toBeVisible()
  await page.reload()
  await button(page, 'Open saved synthesis').click()
  await expect(page.getByRole('article')).toContainText(draft)
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes.filter((n) => n.body.startsWith(draft))).toHaveLength(1)
  expect(data.cards.filter((c) => c.back === draft)).toHaveLength(1)
})

test('an older published board opens its saved note and keeps the draft available after deletion', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const { data, files } = seed()
  const draft = 'Verify what you can retrieve.'
  const board = { ...data.boards[0], draft }
  const saved = publish(data, board, { title, question: title, includeOutline: true })
  delete saved.data.boards![0].publication
  const backup = await exportBackup(saved.data, async (id) => files[id])
  await goToDesk(page)
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'older.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await backup.arrayBuffer()),
  })
  await expect(dialog(page).getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Restore backup', exact: true }).click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await button(page, 'Studio').click()
  await expect(page.getByText('Earlier synthesis', { exact: true })).toBeVisible()
  await expect(button(page, 'Save new version')).toBeVisible()
  await button(page, 'Open saved synthesis').click()
  await expect(page.getByRole('article')).toContainText(draft)
  await button(page, 'Delete main note').click()
  await dialog(page).getByRole('button', { name: 'Delete main note', exact: true }).click()
  await button(page, 'Studio').click()
  await expect(writer(page)).toHaveValue(draft)
  await expect(button(page, 'Open saved synthesis')).toHaveCount(0)
  await button(page, 'Save new version').click()
  await expect(dialog(page).getByRole('checkbox', { name: 'Also create a flashcard' })).not.toBeChecked()
  await button(page, 'Save main note').click()
  await expect(page.getByRole('article')).toContainText(draft)
  await button(page, 'Settings').click()
  const restored = await downloadBackup(page)
  expect(restored.data.cards.filter((card) => card.back === draft)).toHaveLength(1)
  expect(restored.data.boards![0].resultId).not.toEqual(saved.note.id)
})
