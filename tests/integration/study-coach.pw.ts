import type { Page } from '@playwright/test'
import { seed } from '../../src/seed'
import { ensureEntry, withSources } from '../../src/zettel/references'
import { exportBackup } from '../../src/backup'
import { mockCodex } from './coach-fixture'
import { downloadBackup } from './download'
import { expect, goToDesk, test } from './harness'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const textbox = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const picker = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true })
const send = (page: Page) => button(page, 'Send to AI').click()

const title = 'Learning by retrieval'
const body = 'Retrieval exposes gaps.[^1] Practice improves retention.[^2]'
const first = 'A separate citation must not be sent.'
const second = 'Practice improves retention. Try again tomorrow.'
const privateComment = 'My own observation stays here.'
const narrow = 'Practice improves retention.'
const question = 'What improves retention?'
const prompt = 'How would I test each claim?'

async function citedNote(page: Page) {
  const { data, files } = seed()
  const a = ensureEntry(data, { bookId: 'guide-1', page: 1, quote: first })
  const b = ensureEntry(a.data, { bookId: 'guide-1', page: 2, quote: second })
  const notes = b.data.notes
  notes.find((n) => n.id === b.source.entryId)!.body = privateComment
  notes[0] = withSources({ ...notes[0], body, title }, [a.source, b.source])
  const archive = await exportBackup(b.data, async (id) => files[id])
  await page.goto('/#desk')
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'study-coach.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await expect(page.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.goto('/#notes/idea-0')
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

test('a main note with two citations needs an explicit choice and sends only the chosen excerpt', async ({
  page,
}) => {
  const sent = await mockCodex(page, () => ({ question }))
  await citedNote(page)
  await page.keyboard.press('c')
  const choice = picker(page, 'Use for this flashcard')
  const draft = button(page, 'Draft with AI')
  const front = textbox(page, 'Front')
  const back = textbox(page, 'Back')
  await expect(choice).toHaveValue('')
  await expect(front).toHaveValue('')
  await expect(back).toHaveValue('')
  await expect(draft).toHaveCount(0)
  await choice.selectOption('1')
  await expect(back).toHaveValue(second)
  await draft.click()
  await expect(picker(page, 'Draft')).toHaveValue('front')
  await picker(page, 'Recall goal').selectOption('why')
  await button(page, 'Use a shorter excerpt').click()
  await expect(button(page, 'Use highlighted text')).toBeDisabled()
  await expect(button(page, 'Generate draft')).toBeDisabled()
  await textbox(page, 'Flashcard excerpt').evaluate(
    (el: HTMLTextAreaElement, end) => el.setSelectionRange(0, end),
    narrow.length,
  )
  await button(page, 'Use highlighted text').click()
  const instruction = 'Keep it short.'
  await textbox(page, 'Optional instruction').fill(instruction)
  await textbox(page, 'Optional instruction').press('Enter')
  await expect(page.locator('.model-input')).toContainText(narrow)
  await expect(page.locator('.model-input')).not.toContainText('tomorrow')
  expect(sent).toHaveLength(0)
  await button(page, 'Generate draft').click()
  await expect(page.locator('.model-result')).toContainText(question)
  expect(sent[0].postDataJSON()).toEqual({ text: narrow, side: 'front', goal: 'why', instruction })
  await expect(front).toHaveValue('')
  await button(page, 'Apply to front').click()
  await expect(front).toHaveValue(question)
  await expect(draft).toHaveAttribute('aria-expanded', 'false')
  await draft.click()
  await expect(textbox(page, 'Optional instruction')).toHaveValue('')
  await expect(back).toHaveValue(second)
  await back.fill('A shorter answer of my own.')
  await button(page, 'Undo changes').click()
  await expect(front).toHaveValue('')
  await expect(back).toHaveValue('A shorter answer of my own.')
  await choice.selectOption('0')
  await expect(page.locator('.model-panel')).toHaveCount(0)
  await draft.click()
  await expect(page.locator('.model-input')).toContainText(first)
  await expect(page.locator('.model-input')).not.toContainText(narrow)
  await expect(page.locator('.model-input')).not.toContainText(instruction)
  expect(sent).toHaveLength(1)
})

test('main note review begins with a question. Title and wording proposals need separate approval', async ({
  page,
}) => {
  const sent = await mockCodex(page, (req) => {
    switch (req.postDataJSON().task) {
      case 'title':
        return { title: 'Retrieval reveals gaps', reason: 'State the claim.' }
      case 'edit':
        return { before: 'exposes', after: 'reveals', reason: 'Use simpler language.' }
      default:
        return { question: prompt }
    }
  })
  await citedNote(page)
  await button(page, 'Edit').click()
  const heading = textbox(page, 'Note title')
  const writing = textbox(page, 'Note')
  await button(page, 'Review main note').click()
  await expect(button(page, 'Suggest a title')).toHaveCount(0)
  await page.locator('.model-adjust summary').click()
  const instruction = 'Probe the weak point.'
  await textbox(page, 'Optional instruction').fill(instruction)
  expect(sent).toHaveLength(0)
  await send(page)
  await expect(page.locator('.model-result')).toContainText(prompt)
  expect(sent[0].postDataJSON()).toEqual({ task: 'main', text: body, title, instruction })
  await button(page, 'Suggest a title').click()
  expect(sent).toHaveLength(1)
  await send(page)
  await expect(button(page, 'Use title in draft')).toBeVisible()
  expect(sent[1].postDataJSON()).toEqual({ task: 'title', text: body, title })
  await expect(heading).toHaveValue(title)
  await button(page, 'Use title in draft').click()
  await expect(heading).toHaveValue('Retrieval reveals gaps')
  await button(page, 'Undo suggestion').click()
  await expect(heading).toHaveValue(title)
  await send(page)
  await button(page, 'Suggest a small edit').click()
  await send(page)
  await expect(page.locator('.model-result del')).toHaveText('exposes')
  await expect(writing).toHaveValue(body)
  await button(page, 'Use edit in draft').click()
  await expect(writing).toHaveValue(body.replace('exposes', 'reveals'))
  await button(page, 'Undo suggestion').click()
  await expect(writing).toHaveValue(body)
})

test('a proposed split keeps citation markers and the author’s words until both notes are reviewed', async ({
  page,
}) => {
  const sent = await mockCodex(page, (req) =>
    req.postDataJSON().task === 'split'
      ? {
          slot: 's2',
          left: 'Retrieval exposes gaps',
          right: 'Practice helps retention',
          reason: 'Two separate ideas.',
        }
      : { question: prompt },
  )
  await citedNote(page)
  await button(page, 'Edit').click()
  await button(page, 'Review main note').click()
  await send(page)
  await button(page, 'Preview split').click()
  expect(sent).toHaveLength(1)
  await send(page)
  await expect(button(page, 'Review both main notes')).toBeVisible()
  expect(sent[1].postDataJSON()).toEqual({
    task: 'split',
    title,
    parts: ['Retrieval exposes gaps.[^1] ', 'Practice improves retention.[^2]'],
  })
  await expect(textbox(page, 'Note')).toHaveValue(body)
  await button(page, 'Review both main notes').click()
  await expect(textbox(page, 'First main note')).toHaveValue('Retrieval exposes gaps')
  await expect(textbox(page, 'Second main note')).toHaveValue('Practice helps retention')
  await expect(page.locator('.split-prose')).toHaveText([
    'Retrieval exposes gaps.[^1]',
    'Practice improves retention.[^1]',
  ])
  await button(page, 'Save both main notes').click()
  await button(page, 'Undo split').click()
  await expect(textbox(page, 'Note')).toHaveValue(body)
  await expect(textbox(page, 'Note title')).toHaveValue(title)
  expect(sent).toHaveLength(2)
})

test('the learner must try and reveal before a recall check, and the model cannot grade', async ({
  page,
}) => {
  const sent = await mockCodex(page, () => ({ feedback: 'Check the second step.' }))
  await goToDesk(page)
  await page.keyboard.press('Space')
  const check = button(page, 'Check recall with AI')
  const practice = button(page, 'Check this flashcard')
  const progress = page.getByRole('progressbar', { name: 'Session progress' })
  await expect(button(page, 'Type answer')).toBeVisible()
  await button(page, 'Edit flashcard').click()
  await expect(textbox(page, 'Front')).toBeVisible()
  await expect(button(page, 'Improve with AI')).toHaveCount(0)
  await button(page, 'Cancel').click()
  await page.keyboard.press('t')
  const attempt = textbox(page, 'Your answer')
  await attempt.fill('My first attempt')
  await expect(check).toHaveCount(0)
  await expect(practice).toHaveCount(0)
  await attempt.press('Enter')
  await check.click()
  expect(sent).toHaveLength(0)
  await send(page)
  await expect(page.locator('.model-result')).toContainText('Check the second step.')
  expect(sent[0].postDataJSON()).toEqual({
    task: 'recall',
    text: 'My first attempt',
    title: expect.any(String),
    reference: expect.any(String),
  })
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await practice.click()
  await expect(check).toHaveAttribute('aria-expanded', 'false')
  await send(page)
  await expect(page.locator('.model-result')).toContainText('Check the second step.')
  expect(sent[1].postDataJSON()).toEqual({
    task: 'practice',
    text: sent[0].postDataJSON().title,
    reference: sent[0].postDataJSON().reference,
  })
  await button(page, 'Edit this flashcard').click()
  await expect(button(page, 'Improve with AI')).toBeVisible()
  await button(page, 'Cancel').click()
  expect(sent).toHaveLength(2)
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await page.getByRole('button', { name: /Good/ }).click()
  await expect(progress).toHaveAttribute('aria-valuenow', '1')
  await expect(check).toHaveCount(0)
})

test('a signed-out connector retains a manual answer and never submits it', async ({ page }) => {
  const sent = await mockCodex(page, () => ({ question }), 'login')
  await citedNote(page)
  await page.keyboard.press('c')
  await picker(page, 'Use for this flashcard').selectOption('1')
  await textbox(page, 'Back').fill('My answer')
  await button(page, 'Draft with AI').click()
  await expect(page.locator('.model-panel')).toContainText('codex login')
  await expect(button(page, 'Generate draft')).toHaveCount(0)
  await textbox(page, 'Front').fill('What do I think?')
  await button(page, 'Save flashcard').click()
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  expect(sent).toHaveLength(0)
})

test('a selected sentence skips the citation picker and can decline an unsupported answer', async ({
  page,
}) => {
  const sent = await mockCodex(page, () => ({ question: '' }))
  await citedNote(page)
  const excerpt = 'Retrieval exposes gaps.'
  await page
    .locator('article > .prose')
    .first()
    .evaluate((article, text) => {
      const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const i = n.textContent?.indexOf(text) ?? -1
        if (i < 0) continue
        const range = document.createRange()
        range.setStart(n, i)
        range.setEnd(n, i + text.length)
        const selection = window.getSelection()!
        selection.removeAllRanges()
        selection.addRange(range)
        return
      }
      throw Error('Expected prose in the note')
    }, excerpt)
  await button(page, 'Create flashcard').click()
  await expect(picker(page, 'Use for this flashcard')).toHaveValue('selection')
  await expect(textbox(page, 'Back')).toHaveValue(excerpt)
  await button(page, 'Draft with AI').click()
  await button(page, 'Generate draft').click()
  await expect(page.locator('.model-panel')).toContainText('doesn’t support that flashcard')
  expect(sent[0].postDataJSON()).toEqual({ side: 'front', text: excerpt })
  await expect(textbox(page, 'Front')).toHaveValue('')
  await expect(textbox(page, 'Back')).toHaveValue(excerpt)
})

test('placement and link proposals use bounded main notes. Back to review reuses the local question', async ({
  page,
}) => {
  const sent = await mockCodex(page, (req) =>
    req.url().endsWith('/coach')
      ? { question: prompt }
      : { slot: 's1', reason: 'Both involve retrieval practice.' },
  )
  await page.goto('/#maps')
  await button(page, 'Create Topic hub for memory').click()
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Map title').fill('Private working group')
  await modal.getByRole('button', { name: 'Create Topic hub' }).click()
  await expect(page.getByRole('heading', { name: 'Private working group' })).toBeVisible()
  await page.goto('/#notes')
  await button(page, 'New main note').first().click()
  await textbox(page, 'Note title').fill('Spacing a test improves retrieval')
  await textbox(page, 'Note').fill('Retrieval practice helps us learn.')
  await button(page, 'Review main note').click()
  await picker(page, 'Review focus').selectOption('placement')
  await send(page)
  await button(page, 'Compare placements').click()
  const search = page.getByRole('searchbox', { name: 'Find a main note' })
  await picker(page, 'Narrow to a Topic hub').selectOption({
    label: 'Topic hub · Private working group',
  })
  await search.fill('A made-up title to clear local matches')
  await expect(search).toBeFocused()
  await expect(button(page, 'Send to AI')).toHaveCount(0)
  await search.fill('Retrieval practice')
  await send(page)
  await expect(button(page, 'Continue from this idea')).toBeVisible()
  expect(sent[1].url()).toMatch(/\/place$/)
  expect(sent[1].postData()).not.toContain('Private working group')
  expect(sent[1].postDataJSON().candidates).toEqual([
    { title: 'Retrieval practice', body: expect.any(String) },
  ])
  await expect(page.locator('.note-placement summary')).toContainText('Start a new train')
  await button(page, 'Back to review').click()
  await button(page, 'Suggest links').click()
  expect(sent).toHaveLength(2)
  await page.locator('.model-adjust summary').click()
  await picker(page, 'Relationship').selectOption('Contrast')
  await send(page)
  await expect(button(page, 'Add link to draft')).toBeVisible()
  expect(sent[2].url()).toMatch(/\/link$/)
  expect(sent[2].postDataJSON().relationship).toBe('Contrast')
  expect(sent[2].postDataJSON().candidates.length).toBeLessThanOrEqual(6)
  expect(sent[2].postData()).not.toContain('idea-')
  await button(page, 'Dismiss').click()
  await button(page, 'Back to review').click()
  await button(page, 'Compare placements').click()
  await search.fill('Retrieval practice')
  await send(page)
  await button(page, 'Continue from this idea').click()
  await expect(page.locator('.note-placement summary')).toContainText('Retrieval practice')
  await button(page, 'Undo suggestion').click()
  await expect(page.locator('.note-placement summary')).toContainText('Start a new train')
  await send(page)
  await button(page, 'Suggest links').click()
  await search.fill('Retrieval practice')
  await send(page)
  await expect(button(page, 'Unlink Retrieval practice')).toHaveCount(0)
  await button(page, 'Add link to draft').click()
  await expect(button(page, 'Unlink Retrieval practice')).toBeVisible()
  await button(page, 'Undo suggestion').click()
  await expect(button(page, 'Unlink Retrieval practice')).toHaveCount(0)
})

test('the margin explains only the selection until the reader asks to check a comment', async ({
  page,
}) => {
  const sent = await mockCodex(page, (req) =>
    req.postDataJSON().task === 'explain'
      ? { feedback: 'A delayed signal obscures earlier changes.' }
      : { question: prompt },
  )
  await page.goto('/#reader/guide-1')
  await expect(button(page, 'Select text')).toBeVisible()
  await page.keyboard.press('s')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  const quote = await page.evaluate(() => getSelection()!.toString().trim())
  await page.keyboard.press('m')
  await textbox(page, 'Margin comment').fill(privateComment)
  await button(page, 'Explain this passage').click()
  expect(sent).toHaveLength(0)
  await send(page)
  await expect(page.locator('.model-result')).toContainText('A delayed signal')
  expect(sent[0].postDataJSON()).toEqual({ task: 'explain', text: quote })
  await button(page, 'Check against passage').click()
  await expect(page.locator('.model-result')).toHaveCount(0)
  await send(page)
  await expect(page.locator('.model-result')).toContainText(prompt)
  expect(sent[1].postDataJSON()).toEqual({
    task: 'interpretation',
    text: privateComment,
    reference: quote,
  })
  await expect(textbox(page, 'Margin comment')).toHaveValue(privateComment)
})

test('verified trains, structure notes and curated Topic hubs each get their own instructions', async ({
  page,
}) => {
  const sent = await mockCodex(page, (req) =>
    req.postDataJSON().task === 'train'
      ? { feedback: 'A path between two ideas.' }
      : { question: prompt },
  )
  await page.goto('/#atlas/idea-0')
  await expect(button(page, 'Explain this train')).toHaveCount(0)
  await button(page, 'Follow train of thought').click()
  const find = textbox(page, 'Find in Connections')
  await find.fill('The spacing effect')
  await find.press('Enter')
  await button(page, 'Explain this train').click()
  await send(page)
  await expect(page.locator('.model-result')).toContainText('A path between two ideas.')
  const path = sent[0].postDataJSON()
  expect(path).toEqual({
    task: 'train',
    directions: [expect.stringMatching(/forward|both/)],
    steps: [
      { title: 'Retrieval practice', body: expect.any(String) },
      { title: 'The spacing effect', body: expect.any(String) },
    ],
  })
  await page.goto('/#maps')
  await button(page, 'Add sample structure note').click()
  await button(page, 'Review outline').click()
  await picker(page, 'Through').selectOption('1')
  await send(page)
  await expect(page.locator('.model-result')).toContainText(prompt)
  expect(sent[1].postDataJSON()).toEqual({
    task: 'outline',
    text: expect.any(String),
    steps: [{ title: expect.any(String), body: expect.any(String) }],
  })
  await page.goto('/#maps')
  await button(page, 'Create Topic hub for memory').click()
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Map title').fill('A learner’s hub')
  await modal.getByRole('button', { name: 'Create Topic hub' }).click()
  await button(page, 'Review Topic hub').click()
  await send(page)
  await expect(page.locator('.model-result')).toContainText(prompt)
  expect(sent[2].postDataJSON().task).toBe('hub')
  expect(sent[2].postDataJSON().steps.length).toBeLessThanOrEqual(8)
  for (const request of sent) expect(request.postData()).not.toContain('idea-')
})

test('checking a single citation can be stopped without bringing back the canceled result', async ({
  page,
}) => {
  let release!: () => void
  const wait = new Promise<void>((resolve) => {
    release = resolve
  })
  const sent = await mockCodex(page, async () => {
    await wait
    return { question: prompt }
  })
  await citedNote(page)
  await button(page, 'Edit').click()
  await button(page, 'Review main note').click()
  await picker(page, 'Review focus').selectOption('evidence')
  await picker(page, 'Passage').selectOption({ index: 1 })
  await expect(page.locator('.model-input')).not.toContainText(first)
  await send(page)
  await expect.poll(() => sent.length).toBe(1)
  await button(page, 'Stop request').click()
  release()
  expect(sent[0].postDataJSON()).toEqual({ task: 'evidence', text: body, title, reference: second })
  await expect(page.locator('.model-panel')).toContainText('Request stopped.')
  await expect(textbox(page, 'Note')).toHaveValue(body)
  await expect(button(page, 'Preview split')).toHaveCount(0)
})

test('quick capture asks about a fleeting thought and only explores it after a separate request', async ({
  page,
}) => {
  const sent = await mockCodex(page, (req) =>
    req.postDataJSON().task === 'fleeting'
      ? { question: prompt }
      : { feedback: 'What if the delay is shorter than the test?' },
  )
  await goToDesk(page)
  await page.keyboard.press('g')
  await page.keyboard.press('j')
  const thought = textbox(page, 'Fleeting thought')
  await thought.fill(privateComment)
  await button(page, 'Review fleeting note').click()
  await send(page)
  await expect(button(page, 'Suggest a title')).toHaveCount(0)
  await button(page, 'Explore this idea').click()
  expect(sent).toHaveLength(1)
  expect(sent[0].postDataJSON()).toEqual({ task: 'fleeting', text: privateComment })
  await send(page)
  await expect(page.locator('.model-result')).toContainText('shorter than the test')
  expect(sent[1].postDataJSON()).toEqual({ task: 'explore', text: privateComment })
  await expect(thought).toHaveValue(privateComment)
})

test('improving an existing flashcard sends its own text and preserves its schedule and review record', async ({
  page,
}) => {
  const sent = await mockCodex(page, () => ({ question }))
  const snapshot = async () => {
    await button(page, 'Settings').click()
    const { data } = await downloadBackup(page)
    await page.keyboard.press('Escape')
    const flashcard = data.cards.find((c) => c.id === data.logs[0].cardId)!
    return { flashcard, logs: data.logs }
  }
  await goToDesk(page)
  await page.keyboard.press('Space')
  await button(page, 'Show answer').click()
  await page.getByRole('button', { name: /Good/ }).click()
  await page.keyboard.press('Escape')
  const before = await snapshot()
  const { front, back } = before.flashcard
  await page.goto('/#cards')
  await textbox(page, 'Search flashcards').fill(front)
  await page.locator('.lc-prompt').click()
  await button(page, 'Edit').click()
  await button(page, 'Improve with AI').click()
  await expect(button(page, 'Generate draft')).toBeDisabled()
  await picker(page, 'Draft').selectOption('front')
  await button(page, 'Generate draft').click()
  await button(page, 'Apply to front').click()
  expect(sent[0].postDataJSON()).toEqual({
    text: 'Front\n' + front + '\n\nBack\n' + back,
    side: 'front',
  })
  await expect(textbox(page, 'Back')).toHaveValue(back)
  await textbox(page, 'Front').fill('What improves retention over time?')
  await button(page, 'Save flashcard').click()
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  const after = await snapshot()
  expect(after.logs).toEqual(before.logs)
  expect(after.flashcard).toEqual({
    ...before.flashcard,
    front: 'What improves retention over time?',
    updated: after.flashcard.updated,
    source: expect.objectContaining({ ...before.flashcard.source! }),
  })
})

test('passage and comment are exclusive, changing the source clears instructions and a draft needs approval', async ({
  page,
}) => {
  const sent = await mockCodex(page, () => ({ question }))
  await citedNote(page)
  await page.keyboard.press('c')
  await picker(page, 'Use for this flashcard').selectOption('1')
  await page.setViewportSize({ width: 390, height: 720 })
  await button(page, 'Draft with AI').click()
  await expect(button(page, 'Quick templates')).toHaveCount(0)
  await expect(button(page, 'Save flashcard')).toHaveCount(0)
  await expect(button(page, 'Generate draft')).toBeInViewport()
  await textbox(page, 'Optional instruction').fill('For the passage alone')
  await button(page, 'My comment').click()
  await expect(textbox(page, 'Optional instruction')).toHaveValue('')
  await expect(page.locator('.model-input')).toContainText(privateComment)
  await expect(page.locator('.model-input')).not.toContainText(second)
  await button(page, 'Generate draft').click()
  await expect(button(page, 'Apply to front')).toBeVisible()
  expect(sent[0].postDataJSON()).toEqual({ side: 'front', text: privateComment })
  await expect(textbox(page, 'Front')).toHaveValue('')
  await expect(textbox(page, 'Back')).toHaveValue(second)
  await button(page, 'Change options').click()
  expect(sent).toHaveLength(1)
  await button(page, 'Passage').click()
  await button(page, 'Generate draft').click()
  await expect(page.locator('.model-result')).toContainText(question)
  expect(sent[1].postDataJSON()).toEqual({ side: 'front', text: second })
  await button(page, 'Back to editor').click()
  await expect(textbox(page, 'Front')).toHaveValue('')
  await expect(button(page, 'Save flashcard')).toBeVisible()
})

test('an unrelated answer left in the editor cannot enter a new request by default', async ({
  page,
}) => {
  const sent = await mockCodex(page, () => ({ question }))
  await citedNote(page)
  await page.keyboard.press('c')
  await picker(page, 'Use for this flashcard').selectOption('0')
  await expect(textbox(page, 'Back')).toHaveValue(first)
  await picker(page, 'Linked note').selectOption('idea-3')
  await button(page, 'Unlink source').click()
  await expect(textbox(page, 'Back')).toHaveValue(first)
  await button(page, 'Draft with AI').click()
  await expect(page.locator('.model-input')).not.toContainText(first)
  await button(page, 'Generate draft').click()
  await expect(button(page, 'Apply to front')).toBeVisible()
  expect(sent[0].postData()).not.toContain(first)
  expect(sent[0].postDataJSON()).not.toHaveProperty('answer')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Save flashcard')).toBeVisible()
  await expect(textbox(page, 'Back')).toHaveValue(first)
})
