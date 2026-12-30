import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { epubFixture } from '../reader/fixtures'
import { expect, test } from './harness'
import { downloadBackup } from './download'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const box = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const remove = (page: Page) => button(page, 'Delete reference entry and highlight')
const comment = 'Watch the cloud rather than the horizon.'
const prompt = 'What should I follow?'
const passage = 'Follow the movement of a single cloud above the horizon.'
const entries = ['first', 'second'].map((id, index) => {
  const start = 11 + index * (passage.length + 1)
  return {
    id,
    role: 'reference' as const,
    title: index ? 'Second cloud' : 'First cloud',
    body: index ? 'Check its direction.' : comment,
    tags: [],
    links: [],
    updated: 2,
    created: 1,
    source: {
      bookId: 'guide',
      entryId: id,
      highlightId: 'mark-' + id,
      page: 2,
      quote: passage,
      start,
      end: start + passage.length,
    },
  }
})

async function load(page: Page) {
  const file = await exportBackup(
    {
      books: [
        {
          id: 'guide',
          title: 'Field notes',
          author: 'Lumen',
          format: 'epub',
          pages: 2,
          page: 2,
          fraction: 0,
          updated: 1,
        },
      ],
      highlights: entries.map(({ source }) => ({ ...source, id: source.highlightId, color: 'mint' })),
      notes: entries,
      cards: [],
      logs: [],
      positions: {},
    },
    async () => new Blob([new Uint8Array(epubFixture().buffer)]),
  )
  await page.goto('/#desk')
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'passages.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.goto('/#notes/first')
}

async function pauseFlashcard(page: Page, answer?: string) {
  await page.getByRole('article').getByRole('button', { name: 'Create flashcard', exact: true }).click()
  await expect(box(page, 'Back')).toHaveValue(comment)
  await box(page, 'Front').fill(prompt)
  if (answer) await box(page, 'Back').fill(answer)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
}

test('a paused flashcard draft blocks only its own passage until deliberately unlinked', async ({
  page,
}) => {
  await load(page)
  await pauseFlashcard(page)
  await page.reload()
  await page.goto('/#notes/second')
  await button(page, 'Delete reference entry').click()
  await expect(remove(page)).toBeEnabled()
  await button(page, 'Cancel').click()
  await page.setViewportSize({ width: 360, height: 720 })
  await page.goto('/#notes/first')
  await button(page, 'Delete reference entry').click()
  await expect(remove(page)).toBeDisabled()
  await expect(dialog(page)).toContainText('1 item still uses this entry')
  const draft = dialog(page).getByRole('button', { name: /Flashcard draft.*Review draft/ })
  await expect(draft).toContainText(prompt)
  await expect(draft).toContainText('Flashcard source')
  expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await draft.click()
  await expect(box(page, 'Front')).toHaveValue(prompt)
  await expect(box(page, 'Back')).toHaveValue(comment)
  await page.keyboard.press('Escape')
  await button(page, 'Back to review').click()
  await expect(remove(page)).toBeDisabled()
  await draft.click()
  await button(page, 'Unlink source').click()
  await expect(box(page, 'Back')).toHaveValue(comment)
  await box(page, 'Back').fill('A cloud over the horizon.')
  await page.keyboard.press('Escape')
  await button(page, 'Back to review').click()
  await expect(remove(page)).toBeEnabled()
  await remove(page).click()
  await expect(page.getByText('Reference entry deleted', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 820 })
  await button(page, 'New').click()
  await page.getByRole('button', { name: /Resume flashcard/ }).click()
  await expect(box(page, 'Back')).toHaveValue('A cloud over the horizon.')
  await expect(button(page, 'Unlink source')).toHaveCount(0)
})

test('removing a second draft citation preserves the other citation and still checks written links', async ({
  page,
}) => {
  await load(page)
  await page.getByRole('article').getByRole('button', { name: 'Create main note', exact: true }).click()
  await box(page, 'Note title').fill('Relative motion')
  await button(page, 'Add source').click()
  await dialog(page)
    .getByRole('button', { name: /Check its direction/ })
    .click()
  await box(page, 'Note').fill('One.[^1] Two.[^2] See [[Second cloud]].')
  await page.keyboard.press('Escape')
  await page.goto('/#notes/second')
  await button(page, 'Delete reference entry').click()
  await expect(remove(page)).toBeDisabled()
  const draft = dialog(page).getByRole('button', { name: /Main note draft.*Review draft/ })
  await expect(draft).toContainText('Source 2 · Written link')
  await draft.click()
  await button(page, 'Remove source 2').click()
  await button(page, 'Remove from draft').click()
  await expect(box(page, 'Note')).toHaveValue('One.[^1] Two. See [[Second cloud]].')
  await page.keyboard.press('Escape')
  await button(page, 'Back to review').click()
  await expect(remove(page)).toBeDisabled()
  await expect(draft).toContainText('Written link')
  await expect(draft).not.toContainText('Source 2')
  await draft.click()
  await box(page, 'Note').fill('One.[^1] Two. See Second cloud.')
  await button(page, 'Save main note').click()
  await expect(page.getByText('Main note saved', { exact: true })).toBeVisible()
  await button(page, 'Back to review').click()
  await expect(remove(page)).toBeEnabled()
  await remove(page).click()
  await expect(page.getByText('Reference entry deleted', { exact: true })).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes.find((n) => n.title === 'Relative motion')?.sources).toEqual([entries[0].source])
  expect(data.deletedEntries?.map((x) => x.note.id)).toEqual(['second'])
})

test('a legacy flashcard origin without a citation is reviewable and Cancel discards only its draft', async ({
  page,
}) => {
  await load(page)
  // Earlier clients retained the originating reference by note ID only.
  await page.evaluate(
    (front) =>
      sessionStorage.setItem(
        'lumen-tab-drafts-v1',
        JSON.stringify([
          { key: 'previous', kind: 'card', draft: { front, back: 'Read this again.', noteId: 'first' } },
          {
            key: 'other',
            kind: 'card',
            draft: { front: 'Unrelated question', back: 'Read this again.', noteId: 'second' },
          },
        ]),
      ),
    prompt,
  )
  await page.reload()
  await button(page, 'Delete reference entry').click()
  await expect(remove(page)).toBeDisabled()
  await expect(dialog(page)).not.toContainText('Unrelated question')
  await expect(dialog(page)).toContainText('Originating note')
  await dialog(page)
    .getByRole('button', { name: /Flashcard draft.*Review draft/ })
    .click()
  await expect(box(page, 'Front')).toHaveValue(prompt)
  await button(page, 'Cancel').click()
  await button(page, 'Back to review').click()
  await expect(remove(page)).toBeEnabled()
  await button(page, 'Cancel').click()
  await button(page, 'New').click()
  await expect(dialog(page)).toContainText('Unrelated question')
  await expect(dialog(page)).not.toContainText(prompt)
})

test('a different tab can remove an entry without causing a paused draft to recreate it', async ({
  page,
  context,
}) => {
  await load(page)
  const answer = 'My own answer about a moving cloud.'
  await pauseFlashcard(page, answer)
  const other = await context.newPage()
  await other.goto('/#notes/first')
  await button(other, 'Delete reference entry').click()
  await remove(other).click()
  await expect(other.getByText('Reference entry deleted', { exact: true })).toBeVisible()
  await other.close()
  await page.reload()
  await button(page, 'New').click()
  await page.getByRole('button', { name: /Resume flashcard/ }).click()
  await expect(dialog(page).getByRole('alert')).toContainText('without the missing link')
  await expect(box(page, 'Back')).toHaveValue(answer)
  await expect(button(page, 'Unlink source')).toHaveCount(0)
  await button(page, 'Save flashcard').click()
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes.map((n) => n.id)).toEqual(['second'])
  expect(data.cards).toHaveLength(1)
  expect(data.cards[0]).toMatchObject({ front: prompt, back: answer })
  expect(data.cards[0].source).toBeUndefined()
})

test('an interrupted main note loses only the removed mark and renumbers its surviving citations', async ({
  page,
  context,
}) => {
  await load(page)
  // A draft can span an upgrade. This older passage predates entry IDs,
  // while the draft's second citation points to a current reference entry.
  const first = { ...entries[0].source, entryId: undefined }
  const title = 'Following a cloud'
  await page.evaluate(
    (draft) =>
      sessionStorage.setItem(
        'lumen-tab-drafts-v1',
        JSON.stringify([{ key: 'paused', kind: 'note', draft }]),
      ),
    {
      title,
      body: 'Early.[^1] Later.[^2] And again.[^1]',
      source: first,
      sources: [first, entries[1].source],
      links: ['first'],
    },
  )
  const other = await context.newPage()
  await other.goto('/#notes/first')
  await button(other, 'Delete reference entry').click()
  await remove(other).click()
  await expect(other.getByText('Reference entry deleted', { exact: true })).toBeVisible()
  await other.close()
  await page.reload()
  await button(page, 'New').click()
  await page.getByRole('button', { name: /Resume main note/ }).click()
  await expect(dialog(page).getByRole('alert')).toContainText('without the missing link')
  await expect(box(page, 'Note')).toHaveValue('Early. Later.[^1] And again.')
  await expect(button(page, 'Remove source 1')).toBeVisible()
  await expect(button(page, 'Remove source 2')).toHaveCount(0)
  await button(page, 'Save main note').click()
  await expect(page.getByText('Main note saved', { exact: true })).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.notes.find((n) => n.title === title)).toMatchObject({
    sources: [entries[1].source],
    source: entries[1].source,
    links: [],
  })
  expect(data.highlights.map((h) => h.id)).toEqual(['mark-second'])
})
