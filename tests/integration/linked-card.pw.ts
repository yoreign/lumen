import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { ensureEntry, withSources } from '../../src/zettel/references'
import { seed } from '../../src/seed'
import { exportBackup } from '../../src/backup'
import { downloadBackup } from './download'
import { expect, test } from './harness'

const oldQuestion = 'What is one quarter of twenty?'
const question = 'Divide twenty by four.'
const oldAnswer = '4'
const answer = '5'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const input = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const compare = (page: Page) => button(page, 'Compare with linked note')
const current = (page: Page) => page.getByRole('group', { name: 'Current linked note' })
const linked = (page: Page) => page.getByRole('combobox', { name: 'Linked note' })
const front = (page: Page) => input(page, 'Front')
const back = (page: Page) => input(page, 'Back')

async function setup(page: Page, change?: (example: ReturnType<typeof seed>) => void) {
  const example = seed()
  const { notes, cards } = example.data
  Object.assign(notes[0], { title: 'Fractions', question, body: answer })
  // This card has its own deck and book citation, distinct from the linked note.
  const citation = ensureEntry(example.data, notes[7].source!)
  example.data.notes = citation.data.notes
  Object.assign(cards[0], {
    front: oldQuestion,
    back: oldAnswer,
    deck: 'Arithmetic',
    source: citation.source,
    flagged: true,
  })
  change?.(example)
  const archive = await exportBackup(example.data, async (id) => example.files[id])
  await page.goto('/')
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'linked-card.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await expect(page.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
}

async function select(page: Page, prompt = oldQuestion) {
  await page.goto('/#cards')
  await input(page, 'Search flashcards').fill(prompt)
  await expect(page.locator('.lc-prompt')).toHaveCount(1)
  await expect(page.locator('.lc-prompt')).toContainText(prompt)
}

async function edit(page: Page, prompt = oldQuestion) {
  await select(page, prompt)
  const row = page.locator('.lc-prompt')
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click()
  await button(page, 'Edit').click()
  await expect(front(page)).toBeFocused()
}

async function backup(page: Page) {
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  await page.keyboard.press('Escape')
  return {
    card: data.cards.find((card) => card.id === 'sample-0')!,
    logs: data.logs,
    note: data.notes[0],
  }
}

test('a note correction reaches recall only after an explicit save, without changing review history', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const time = Date.now() + 60_000
  await page.clock.setFixedTime(new Date(time))
  await setup(page, ({ data }) =>
    Object.assign(data.notes[0], { question: oldQuestion, body: oldAnswer }),
  )
  for (const rating of ['1', '4']) {
    await select(page)
    await button(page, 'Review now 1').click()
    await expect(page.getByRole('heading', { name: oldQuestion })).toBeVisible()
    await page.keyboard.press('Space')
    await expect(page.locator('.lc-answer-copy p')).toHaveText(oldAnswer)
    await page.keyboard.press(rating)
    await button(page, 'Done').click()
    if (rating === '1') {
      await page.goto('/#notes/idea-0')
      await expect(page.getByRole('heading', { name: 'Fractions' })).toBeVisible()
      await button(page, 'Edit').click()
      await input(page, 'Recall question').fill(question)
      await input(page, 'Note').fill(answer)
      await page.keyboard.press('Control+Enter')
      await expect(page.getByText('Main note saved', { exact: true })).toBeVisible()
      await page.clock.setFixedTime(new Date(time + 61_000))
    }
  }
  const before = await backup(page)
  expect(before.logs.map((l) => l.grade)).toEqual([1, 4])
  expect(before.card.flagged).toBe(true)
  await edit(page)
  await expect(compare(page)).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('dialog')).not.toContainText(question)
  await front(page).press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(compare(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(current(page)).toContainText(question)
  await expect(current(page).getByRole('region', { name: 'Answer' })).toHaveText(answer)
  await expect(back(page)).toHaveValue(oldAnswer)
  await page.keyboard.press('Tab')
  await expect(button(page, 'Use question')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Use answer')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(back(page)).toBeFocused()
  await expect(front(page)).toHaveValue(oldQuestion)
  await expect(back(page)).toHaveValue(answer)
  await button(page, 'Cancel').click()
  expect(await backup(page)).toEqual(before)
  await edit(page)
  await compare(page).click()
  await button(page, 'Use answer').click()
  await expect(back(page)).toBeFocused()
  await back(page).press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await page.reload()
  const after = await backup(page)
  expect(after.card).toEqual({ ...before.card, back: answer, updated: after.card.updated })
  expect(after.logs).toEqual(before.logs)
  expect(after.note).toEqual(before.note)
  await select(page)
  await button(page, 'Practice 1').click()
  const practice = page.getByRole('region', { name: 'Practice', exact: true })
  await expect(practice.getByRole('heading')).toHaveText(oldQuestion)
  await expect(practice.locator('.lc-answer-copy')).toHaveCount(0)
  await expect(practice.getByText(answer, { exact: true })).toHaveCount(0)
  await expect(compare(page)).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(practice.locator('.lc-answer-copy p')).toHaveText(answer)
})

test('each side can be reverted independently and the chosen text survives a resumed draft', async ({
  page,
}) => {
  await setup(page)
  await edit(page)
  const ownFront = 'My deliberately shorter question'
  const ownBack = 'Twenty quarters?'
  await front(page).fill(ownFront)
  await front(page).press('Tab')
  await expect(back(page)).toBeFocused()
  await back(page).fill(ownBack)
  await compare(page).click()
  await button(page, 'Use question').click()
  await expect(front(page)).toBeFocused()
  await expect(front(page)).toHaveValue(question)
  await expect(back(page)).toHaveValue(ownBack)
  await button(page, 'Use answer').click()
  await expect(back(page)).toHaveValue(answer)
  await compare(page).click()
  await compare(page).click()
  await button(page, 'Undo question').click()
  await expect(front(page)).toHaveValue(ownFront)
  await expect(back(page)).toHaveValue(answer)
  await button(page, 'Undo answer').click()
  await expect(back(page)).toHaveValue(ownBack)
  await button(page, 'Use question').click()
  await expect(front(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await page.reload()
  await button(page, 'New').click()
  await page.getByRole('button', { name: /^Resume flashcard/ }).click()
  await expect(front(page)).toHaveValue(question)
  await expect(back(page)).toHaveValue(ownBack)
  await expect(compare(page)).toHaveAttribute('aria-expanded', 'false')
  await compare(page).click()
  await expect(current(page)).toContainText('Matches front')
  await expect(button(page, 'Use question')).toHaveCount(0)
  await button(page, 'Save flashcard').click()
  const { card } = await backup(page)
  expect(card).toMatchObject({ front: question, back: ownBack, deck: 'Arithmetic', noteId: 'idea-0' })
})

test('comparison recognizes a flashcard citation anywhere in the linked main note', async ({ page }) => {
  await setup(page, ({ data }) => {
    const first = ensureEntry(data, data.notes[0].source!)
    data.notes = first.data.notes
    data.notes[0] = withSources(data.notes[0], [first.source, data.cards[0].source!])
  })
  await edit(page)
  await compare(page).click()
  await expect(current(page)).toContainText(question)
  await expect(current(page)).not.toContainText('Check the citation before saving')
  await button(page, 'Use answer').click()
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  const { card, note } = await backup(page)
  expect(card.back).toBe(answer)
  expect(card.source).toEqual(note.sources?.[1])
  expect(card.source).not.toEqual(note.sources?.[0])
})

test('the picker changes the comparison explicitly and the source quote never replaces the card citation', async ({
  page,
}) => {
  await setup(page, ({ data }) => {
    data.notes[1].body = ''
    Object.assign(data.notes[2], { body: '', question: 'Another question?', source: undefined })
  })
  await edit(page)
  await compare(page).click()
  await linked(page).selectOption('idea-2')
  await expect(compare(page)).toHaveAttribute('aria-expanded', 'false')
  await compare(page).click()
  await expect(current(page)).toContainText('no answer text')
  await expect(button(page, 'Use answer')).toHaveCount(0)
  await linked(page).selectOption('')
  await expect(compare(page)).toHaveCount(0)
  await linked(page).selectOption('idea-1')
  await compare(page).click()
  await expect(current(page)).toContainText('no recall question')
  await expect(button(page, 'Use question')).toHaveCount(0)
  await expect(front(page)).toHaveValue(oldQuestion)
  await expect(back(page)).toHaveValue(oldAnswer)
  const quote = current(page).getByRole('region', { name: 'Answer from source quote' })
  await expect(quote).toContainText('Spreading practice')
  await expect(current(page)).toContainText('Check the citation before saving')
  const text = await quote.innerText()
  await button(page, 'Use answer').click()
  await expect(back(page)).toHaveValue(text)
  await button(page, 'Save flashcard').click()
  const { card } = await backup(page)
  expect(card).toMatchObject({
    noteId: 'idea-1',
    front: oldQuestion,
    back: text,
    deck: 'Arithmetic',
    source: { bookId: 'guide-1', page: 3 },
  })
})

test('new cards, blanks, delimited equations and masked diagrams keep their dedicated controls', async ({
  page,
}) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 140
    canvas.height = 100
    canvas.getContext('2d')!.fillRect(55, 30, 40, 40)
    return canvas.toDataURL().split(',')[1]
  })
  await setup(page, ({ data, files }) => {
    data.cards[1].front = 'Cloze sample […]'
    data.cards[2].back = String.raw`\(x+2\)`
    data.cards[3].front = 'Masked sample'
    data.cards[3].figure = {
      id: 'fig-comparison',
      width: 140,
      height: 100,
      masks: [{ x: 0.3, y: 0.3, w: 0.4, h: 0.4 }],
      cue: 'A diagram with a hidden label',
    }
    files['fig-comparison'] = new Blob([new Uint8Array(Buffer.from(png, 'base64'))])
  })
  await page.goto('/#cards')
  await button(page, 'Create flashcard').click()
  await linked(page).selectOption('idea-0')
  await expect(compare(page)).toHaveCount(0)
  await button(page, 'Cancel').click()
  for (const term of ['Cloze sample', 'distinctive cue', 'Masked sample']) {
    await edit(page, term)
    await expect(compare(page)).toHaveCount(0)
    if (term === 'Masked sample') {
      await expect(button(page, 'Mask 1')).toBeVisible()
      await button(page, 'Remove image').click()
      await expect(compare(page)).toHaveCount(0)
    }
    await button(page, 'Cancel').click()
  }
  await edit(page, 'Masked sample')
  await expect(button(page, 'Mask 1')).toBeVisible()
  await expect(page.getByLabel('Clues before reveal')).toHaveValue('A diagram with a hidden label')
})

test('a narrow night editor previews and copies the full literal note without sideways overflow', async ({
  page,
}) => {
  const long = '<img src="https://example.invalid/no">\n\n' + 'déjà vu '.repeat(240) + 'End'
  await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
  await setup(page, ({ data }) => {
    data.notes[0].body = long
    data.notes[0].question = 'יש תשובה? ' + '字'.repeat(140)
  })
  await page.setViewportSize({ width: 320, height: 568 })
  await edit(page)
  await compare(page).click()
  const copy = current(page).getByRole('region', { name: 'Answer' })
  await expect(current(page).locator('img')).toHaveCount(0)
  await expect(copy).toHaveAttribute('tabindex', '0')
  await copy.focus()
  await page.keyboard.press('End')
  await expect.poll(() => copy.evaluate((box) => box.scrollTop)).toBeGreaterThan(0)
  await expect(button(page, 'Save flashcard')).toBeInViewport({ ratio: 1 })
  expect(await page.getByRole('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(
    2,
  )
  const result = await new AxeBuilder({ page })
    .include('.lc-linked')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(result.violations.map((v) => [v.id, v.nodes[0].failureSummary])).toEqual([])
  await button(page, 'Use answer').click()
  await expect(back(page)).toBeFocused()
  await expect(back(page)).toHaveValue(long)
  await expect(back(page)).toBeInViewport()
})

test('a matching earlier answer is disclosed only after reveal and can be compared before grading', async ({
  page,
}) => {
  test.setTimeout(90000)
  await setup(page, ({ data }) => {
    data.noteHistory = [
      {
        id: 'earlier',
        kind: 'edit',
        at: Date.now(),
        note: { ...data.notes[0], question: oldQuestion, body: oldAnswer },
      },
    ]
  })
  const before = await backup(page)
  await select(page)
  await button(page, 'Review now 1').click()
  const cue = page.getByText('This flashcard matches an earlier version of the linked note.')
  const compareNow = button(page, 'Compare note')
  await expect(page.getByRole('heading', { name: oldQuestion })).toBeVisible()
  await expect(cue).toHaveCount(0)
  await expect(compareNow).toHaveCount(0)
  await page.keyboard.press('t')
  await input(page, 'Your answer').fill(answer)
  await input(page, 'Your answer').press('Enter')
  await expect(cue).toBeVisible()
  await expect(page.locator('.lc-answer-copy p')).toHaveText(oldAnswer)
  await page.keyboard.press('t')
  await expect(page.getByText(/Text differs/).first()).toBeVisible()
  await expect(compareNow).toBeVisible()
  await page.keyboard.press('e')
  await expect(compare(page)).toBeFocused()
  await expect(compare(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(current(page)).toContainText(question)
  await expect(back(page)).toHaveValue(oldAnswer)
  await button(page, 'Cancel').click()
  await expect(cue).toBeVisible()
  await expect(page.locator('.lc-response p')).toHaveText(answer)
  expect(await backup(page)).toEqual(before)
  await page.setViewportSize({ width: 320, height: 620 })
  await compareNow.click()
  await expect(current(page)).toContainText(answer)
  await button(page, 'Use answer').click()
  await back(page).press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await expect(cue).toHaveCount(0)
  await expect(input(page, 'Your answer')).toHaveValue('')
  await input(page, 'Your answer').press('Enter')
  await expect(cue).toHaveCount(0)
  await expect(page.locator('.lc-answer-copy p')).toHaveText(answer)
  await page.setViewportSize({ width: 1280, height: 820 })
  const after = await backup(page)
  expect(after.logs).toEqual(before.logs)
  expect(after.card).toEqual({ ...before.card, back: answer, updated: after.card.updated })
  expect(after.note).toEqual(before.note)
})
