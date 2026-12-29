import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { indexNotes } from '../../src/links'
import { gradeCard } from '../../src/recall/scheduler'
import { blank, seed } from '../../src/seed'
import { addPin, newBoard, publish } from '../../src/studio/model'
import { deleteNote, restoreVersion, saveNote } from '../../src/versions'
import { downloadBackup } from './download'
import { expect, goToDesk, test } from './harness'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const dialog = (p: Page) => p.getByRole('dialog')
const question = 'What should I do after reading?'

async function openBoard(page: Page, includeOutline: boolean) {
  const { data, files } = seed()
  const source = data.notes[0].source!
  const board = addPin(
    { ...newBoard(question), draft: 'Try to explain the argument.' },
    { source },
    'support',
  )
  const first = publish({ ...blank(), books: [data.books[0]] }, board, {
    title: question,
    question,
    includeOutline,
  })
  const original = first.data.notes[0]
  const direct = { ...first.note, body: first.note.body + '\n\nEdited separately in Notes.' }
  const { card, log } = gradeCard(first.data.cards[0], 3)
  let saved = saveNote({ ...first.data, cards: [card], logs: [log] }, first.note, direct)
  if (includeOutline) {
    // The old title now points elsewhere. Restoring the source did not reclaim it.
    const deleted = deleteNote(saved, original.id)
    const reused = saveNote(deleted, undefined, {
      ...original,
      id: 'other',
      source: undefined,
      body: 'An unrelated topic.',
    })
    saved = restoreVersion(reused, deleted.noteHistory![0]).data
  }
  const backup = await exportBackup(saved, async (id) => files[id])
  await restoreBoard(page, backup)
  return { card, log, direct, original, source }
}

async function restoreBoard(page: Page, backup: Blob) {
  await goToDesk(page)
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'passages.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await backup.arrayBuffer()),
  })
  await expect(dialog(page).getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await button(page, 'Studio').click()
  await expect(page.getByRole('heading', { name: question })).toBeVisible()
}

for (const outline of [true, false]) {
  const problem = outline ? 'a reused wiki title' : 'a removed citation on an explicit link'
  test(
    'Studio repairs ' + problem + ' from the keyboard without changing the original note or card',
    async ({ page }) => {
      test.setTimeout(90_000)
      const { card, log, direct, original, source } = await openBoard(page, outline)
      if (!outline) {
        await button(page, 'Open saved synthesis').click()
        await page
          .getByRole('article')
          .getByRole('button', { name: original.title, exact: true })
          .click()
        await button(page, 'Edit').click()
        await button(page, 'Remove citation').click()
        await dialog(page).getByLabel('Note title').press('Control+Enter')
        await expect(dialog(page)).toHaveCount(0)
        await button(page, 'Studio').click()
      } else {
        await page.setViewportSize({ width: 320, height: 568 })
      }
      await expect(page.getByText('1 missing citation')).toBeVisible()
      await expect(page.getByText('Saved', { exact: true })).toHaveCount(0)
      await expect(button(page, 'Open saved synthesis')).toBeVisible()
      await expect(button(page, 'Save new version')).toBeVisible()
      const pin = page.getByRole('button', { name: outline ? /Source unlinked/ : /Citation missing/ })
      const writer = page.getByRole('textbox', { name: 'Your synthesis' })
      await page.keyboard.press('j')
      await expect(pin).toBeFocused()
      await expect(pin).toBeInViewport()
      if (outline) {
        expect(
          await page.locator('.view-studio').evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThan(2)
        await page.keyboard.press('Space')
        await expect(writer).toBeFocused()
        await expect(pin).toHaveCount(0)
        await expect(page.getByText('1 missing citation')).toHaveCount(0)
        await writer.press('Control+Enter')
        await expect(button(page, 'Hide sources')).toBeFocused()
        await expect(pin).toBeVisible()
      }
      await page.keyboard.press('w')
      await expect(writer).toBeFocused()
      await expect(writer).toHaveAccessibleDescription(/restore the links/)
      await writer.press('Control+Enter')
      await expect(dialog(page)).toContainText(
        outline
          ? '1 passage will link to an existing source note'
          : '1 passage will become a new source note',
      )
      expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
      await expect(dialog(page).getByLabel('Include the outline and comments')).toBeChecked({
        checked: outline,
      })
      const make = dialog(page).getByLabel('Also make a review card')
      await expect(make).not.toBeChecked()
      await make.check()
      await expect(button(page, 'Save note and card')).toBeDisabled()
      await make.uncheck()
      await dialog(page).getByLabel('Note title').press('Control+Enter')
      await expect(page.getByRole('heading', { name: question + ' (2)', exact: true })).toBeVisible()
      const destination = original.title + (outline ? ' (restored)' : ' (2)')
      await page
        .getByRole('article')
        .getByRole('button', { name: destination, exact: true })
        .first()
        .click()
      await expect(page.getByRole('article').locator('.source-quote')).toContainText(source.quote)
      await page.keyboard.press('g')
      await page.keyboard.press('s')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await expect(button(page, 'Save new version')).toHaveCount(0)
      await page.setViewportSize({ width: 1440, height: 960 })
      await button(page, 'Settings').click()
      const { data } = await downloadBackup(page)
      const index = indexNotes(data.notes)
      expect(index.byId.get(direct.id)).toEqual(direct)
      expect(data.cards).toEqual([card])
      expect(data.logs).toEqual([log])
      const current = data.boards![0].resultId!
      expect(current).not.toBe(direct.id)
      const linked = index.outgoing.get(current)!
      expect(linked).toMatchObject([{ source }])
      if (outline) expect(linked[0].id).toBe(original.id)
      else expect(linked[0].id).not.toBe(original.id)
    },
  )
}

test('a restored outline keeps two same-name pins distinct and reports each kind of missing link', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const { data, files } = seed()
  const source = data.notes[0].source!
  const note = {
    id: 'memory',
    title: 'Recall',
    body: 'Check the argument.',
    tags: [],
    links: [],
    created: 1,
    updated: 1,
  }
  const other = { ...note, id: 'another', title: 'RECALL', body: 'Test the details.' }
  let board = { ...newBoard(question), draft: 'Explain the argument.' }
  board = addPin(board, { noteId: note.id }, 'support')
  board = addPin(board, { noteId: other.id }, 'challenge')
  board = addPin(board, { source }, 'support')
  board = addPin(board, { noteId: 'absent' }, 'question')
  const first = publish({ ...blank(), books: [data.books[0]], notes: [note, other] }, board, {
    title: question,
    question,
    includeOutline: true,
  })
  const direct = { ...first.note, body: 'My edits. [[Recall]] and [[RECALL]]', links: [] }
  const edited = saveNote(first.data, first.note, direct)
  const missing = deleteNote(edited, edited.notes.find((n) => n.source)!.id)
  await restoreBoard(page, await exportBackup(missing, async (id) => files[id]))
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(page.getByText('2 missing links')).toBeVisible()
  await expect(page.getByRole('button', { name: /Note unlinked/ })).toContainText(note.body)
  await expect(page.getByText('Citation missing')).toBeVisible()
  await expect(page.getByText('Note unavailable')).toBeVisible()
  const writer = page.getByRole('textbox', { name: 'Your synthesis' })
  await writer.press('Control+Enter')
  await expect(dialog(page)).toContainText('1 pinned note will be linked again')
  await expect(dialog(page)).toContainText('1 passage will become a new source note')
  await expect(dialog(page)).not.toContainText('existing source note')
  await expect(dialog(page)).toContainText('1 unavailable note will be skipped')
  expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('2 missing links')).toBeVisible()
  await writer.press('Control+Enter')
  await dialog(page).getByLabel('Note title').press('Control+Enter')
  await expect(page.getByRole('heading', { name: question + ' (2)', exact: true })).toBeVisible()
  await page.keyboard.press('g')
  await page.keyboard.press('s')
  await expect(page.getByText('1 note skipped')).toBeVisible()
  await expect(button(page, 'Open saved synthesis')).toBeVisible()
  await expect(button(page, 'Save new version')).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 960 })
  await button(page, 'Settings').click()
  const { data: repaired } = await downloadBackup(page)
  const index = indexNotes(repaired.notes)
  const latest = index.byId.get(repaired.boards![0].resultId!)!
  expect(index.byId.get(direct.id)).toEqual(direct)
  expect(latest.links).toEqual([note.id, other.id])
  expect(latest.body).not.toMatch(/\[\[recall\]\]/i)
  expect(index.outgoing.get(latest.id)).toMatchObject([note, other, { source }])
  expect(repaired.cards).toEqual(first.data.cards)
})
