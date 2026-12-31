import { downloadBackup } from './download'
import { withBlockedWrite } from './blocked'
import { expect, test } from './harness'

test.describe('Flow question selection', () => {
  test.use({ hasTouch: true })

  test('Tab selects a suggestion immediately while tap, click and returning to an edit keep a caret', async ({
    page,
  }) => {
    await page.goto('/#flow/idea-0')
    await page.getByRole('button', { name: /Start session/ }).click()
    await page.getByRole('button', { name: /Hide note/ }).click()
    const answer = page.getByRole('textbox', { name: 'Your explanation' })
    await answer.fill('Try recalling the idea before checking.')
    await answer.press('Control+Enter')
    await page.getByRole('button', { name: /Connect ideas/ }).click()
    const title = page.getByRole('textbox', { name: 'Reflection title' })
    const cue = page.getByRole('textbox', { name: 'Question for later' })
    const range = () => cue.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])
    await title.fill('Retrieving a memory')
    const suggested = await cue.inputValue()
    expect(suggested).toMatch(/^Retrieving a memory/)
    await cue.tap({ position: { x: 60, y: 22 } })
    const [tapStart, tapEnd] = await range()
    expect(tapStart).toBe(tapEnd)
    await title.focus()
    await cue.click({ position: { x: 80, y: 22 } })
    const [clickStart, clickEnd] = await range()
    expect(clickStart).toBe(clickEnd)
    await cue.press('Shift+Tab')
    await expect(title).toBeFocused()
    // Type before releasing Tab. A deferred selection must never take the first word.
    await page.keyboard.down('Tab')
    expect(await range()).toEqual([0, suggested.length])
    await page.keyboard.insertText('How')
    await page.keyboard.up('Tab')
    await page.keyboard.insertText(' do I check?')
    await expect(cue).toHaveValue('How do I check?')
    await title.press('Tab')
    await expect(cue).toBeFocused()
    const [start, end] = await range()
    expect(start).toBe(end)
  })
})

test('two passages on one page yield distinct questions on cards and one-day checks', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const box = (name: string) => page.getByRole('textbox', { name, exact: true })
  const key = (name: string) => page.keyboard.press(name)
  const later = box('Question for later')
  const title = box('Reflection title')
  const cues = [
    'What can fluent reading hide?',
    'What does putting the score away test?\nGive an example.',
  ]
  const answers = ['A gap in understanding.', 'Whether the musician can recall the next bar.']
  await page.goto('/#reader/guide-0')
  for (const [i, cue] of cues.entries()) {
    // The paragraph can paint before the reader has indexed its passages.
    await expect(button('Select text')).toBeVisible()
    await key('s')
    await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
    await key('ArrowDown')
    if (i) await key('ArrowDown')
    await expect
      .poll(() => page.evaluate(() => window.getSelection()?.toString()))
      .toMatch(i ? /musician/ : /ease of recognizing/)
    await key('Shift+f')
    await expect(page.getByRole('button', { name: /Hide passage/ })).toBeVisible()
    await key('Space')
    await box('Your explanation').fill(answers[i])
    await key('Control+Enter')
    await key('Control+Enter')
    await expect(page.getByRole('heading', { name: 'Build a connection' })).toBeFocused()
    await key('Tab')
    await expect(title).toBeFocused()
    const topic = i ? 'Musical memory' : 'Fluency and recall'
    await title.fill(topic)
    await key('Tab')
    await expect(later).toBeFocused()
    await expect(later).toHaveValue(new RegExp('^' + topic))
    await page.keyboard.insertText(cue)
    const renamed = topic + ' in practice'
    await title.fill(renamed)
    await expect(later).toHaveValue(cue)
    if (!i) {
      await button('Settings').click()
      await expect(button('Restore backup')).toBeEnabled()
      expect((await downloadBackup(page)).data.flow).toMatchObject({
        title: renamed,
        laterQuestion: cue,
      })
      await page.reload()
      await expect(title).toHaveValue(renamed)
      await expect(later).toHaveValue(cue)
    }
    await later.press('Control+Enter')
    await button('Create flashcard').click()
    await page.getByLabel('Use for this flashcard').selectOption('note')
    await expect(box('Front')).toHaveValue(cue)
    await expect(box('Back')).toHaveValue(answers[i])
    await box('Front').press('Control+Enter')
    await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
    await button('Predict recall').click()
    await expect(box('Question')).toHaveValue(cue)
    await expect(box('Reference answer')).toHaveValue(answers[i])
    if (i) {
      await page.getByRole('radio', { name: 'Likely', exact: true }).check()
      await key('Control+Enter')
      await expect(page.getByRole('dialog')).toContainText('Prediction saved')
    }
    await key('Escape')
    if (!i) await page.getByRole('button', { name: /Continue reading § 4/ }).click()
  }
  await button('Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.flow).not.toHaveProperty('laterQuestion')
  expect(data.forecast?.active?.cue).toBe(cues[1])
  const sources = cues.map((cue) => {
    const note = data.notes.find((n) => n.question === cue)
    expect(note?.source).toMatchObject({ bookId: 'guide-0', page: 4 })
    expect(data.cards.find((c) => c.front === cue)?.noteId).toBe(note!.id)
    return note!.source!.quote
  })
  expect(sources[0]).not.toBe(sources[1])
})

test('Flow keeps the answer out of a margin-based cue and preserves a hand-written question', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const box = (name: string) => page.getByRole('textbox', { name, exact: true })
  const observation = 'Another turn of the tap before the hot water arrives can cause an overshoot.'
  const rule = 'Wait for one adjustment to take effect before making another.'
  const answer = rule + ' Check the water.'
  const question = 'How could you avoid overshooting the desired temperature?'
  await page.goto('/#reader/guide-1')
  await expect(button('Select text')).toBeVisible()
  await page.keyboard.press('m')
  await box('Margin comment').fill(observation)
  await box('Margin comment').press('Control+Enter')
  await button('Open saved reference entry').click()
  await button('Study in Flow').click()
  await page.getByRole('button', { name: /Start session/ }).click()
  await page.getByRole('button', { name: /Hide note/ }).click()
  await expect(page.getByRole('main').getByText(observation, { exact: true })).not.toBeVisible()
  await box('Your explanation').fill(answer)
  await box('Your explanation').press('Control+Enter')
  await page.keyboard.press('Control+Enter')
  const later = box('Question for later')
  const title = box('Reflection title')
  // The entry's internal location (“Section 2”) is not a recall prompt.
  await expect(title).toHaveValue('')
  await expect(later).toHaveValue('')
  await expect(later).toHaveAccessibleDescription(/may give away the answer/)
  await title.fill('Response delay')
  await expect(later).toHaveValue(/^Response delay/)
  await title.clear()
  await expect(later).toHaveValue('')
  await title.fill(rule)
  await expect(later).toHaveValue('')
  await title.fill('Wait')
  await expect(later).toHaveValue(/^Wait\n/)
  await title.fill(answer)
  await expect(later).toHaveValue('')
  await later.fill(question)
  await title.fill('E = mc²')
  await expect(later).toHaveValue(question)
  await title.fill('Avoiding overshoot')
  await title.press('Control+Enter')
  await button('Create flashcard').click()
  await page.getByLabel('Use for this flashcard').selectOption('note')
  await expect(box('Front')).toHaveValue(question)
  await expect(box('Back')).toHaveValue(answer)
})

test('a page entry with topics alone starts without a generated question', async ({ page }) => {
  await page.goto('/#reader/guide-1')
  await expect(page.getByRole('button', { name: 'Select text', exact: true })).toBeVisible()
  await page.keyboard.press('m')
  const topics = page.getByRole('textbox', { name: 'Topics', exact: true })
  await topics.fill('#Delays')
  await topics.press('Control+Enter')
  await page.getByRole('button', { name: 'Open saved reference entry' }).click()
  const article = page.getByRole('article')
  await expect(article).toContainText('#delays')
  await expect(article.locator('.source-quote p')).toHaveCount(0)
  await article.getByRole('button', { name: 'Study in Flow' }).click()
  await page.getByRole('button', { name: /Start session/ }).click()
  await page.getByRole('button', { name: /Hide note/ }).click()
  const response = page.getByRole('textbox', { name: 'Your explanation' })
  await response.fill('Changing the tap again can make the water too hot.')
  await response.press('Control+Enter')
  await page.keyboard.press('Control+Enter')
  const later = page.getByRole('textbox', { name: 'Question for later' })
  await expect(later).toHaveValue('')
  await page.getByRole('textbox', { name: 'Reflection title' }).fill('How does overshoot happen?')
  await expect(later).toHaveValue('How does overshoot happen?')
})

test('quick save stays available when a repeated prompt needs a better cue', async ({ page }) => {
  await page.goto('/#flow/idea-0')
  const later = page.getByRole('textbox', { name: 'Question for later' })
  async function reflect(answer: string) {
    await page.getByRole('button', { name: /Start session/ }).click()
    await page.getByRole('button', { name: /Hide note/ }).click()
    const writing = page.getByRole('textbox', { name: 'Your explanation' })
    await writing.fill(answer)
    await writing.press('Control+Enter')
    await page.keyboard.press('Control+Enter')
  }
  await reflect('The first example.')
  await expect(later).toHaveValue(/^Retrieval practice/)
  await page.keyboard.press('Control+Enter')
  await page.getByRole('button', { name: /Done/ }).click()
  await reflect('A second example.')
  await expect(later).toHaveValue('')
  await expect(later).toHaveAccessibleDescription(/Another note uses this prompt/)
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Create flashcard', exact: true }).click()
  await page.getByLabel('Use for this flashcard').selectOption('note')
  await expect(page.getByRole('textbox', { name: 'Front', exact: true })).toHaveValue('')
  await expect(page.getByRole('textbox', { name: 'Back', exact: true })).toHaveValue('A second example.')
})

test('cancelling End and a source switch keeps the first attempt while rewriting', async ({ page }) => {
  await page.goto('/#flow/idea-0')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const writing = page.getByRole('textbox', { name: 'Your explanation' })
  const first = 'My first attempt is worth keeping.'
  await page.getByRole('button', { name: /Start session/ }).click()
  await page.getByRole('button', { name: /Hide note/ }).click()
  await writing.fill(first)
  await writing.press('Control+Enter')
  await writing.fill('')
  await button('End session').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('End this session?')
  await button('Cancel').click()
  await page.getByText('Your first attempt').click()
  await expect(page.getByText(first)).toBeVisible()
  await button('Main notes').click()
  await page
    .locator('.notes-list')
    .getByRole('button', { name: /^Feedback loops/ })
    .click()
  await button('Study in Flow').click()
  await expect(dialog).toContainText('Switch the material in Flow?')
  await button('Cancel').click()
  await button('Flow').click()
  await expect(writing).toHaveValue('')
  await page.getByText('Your first attempt').click()
  await expect(page.getByText(first)).toBeVisible()
})

test('a switch confirmation cannot discard a session that finished saving while the dialog was open', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.goto('/#flow/idea-0')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const writing = page.getByRole('textbox', { name: 'Your explanation' })
  await page.getByRole('button', { name: /Start session/ }).click()
  await page.getByRole('button', { name: /Hide note/ }).click()
  await writing.fill('Recall the claim, then check it against a reliable source.')
  await writing.press('Control+Enter')
  await page.getByRole('button', { name: /Connect ideas/ }).click()
  const title = page.getByRole('textbox', { name: 'Reflection title' })
  const heading = 'The difficult second attempt'
  await expect(title).toBeVisible()
  await withBlockedWrite(page, async () => {
    await title.fill(heading)
    await title.press('Control+Enter')
    await expect(button('Saving…')).toBeDisabled()
    await button('Main notes').click()
    await page
      .locator('.notes-list')
      .getByRole('button', { name: /^Feedback loops/ })
      .click()
    await button('Study in Flow').click()
    await expect(button('Discard and switch')).toBeVisible()
  })
  await expect(page.locator('.notes-list')).toContainText(heading)
  await button('Discard and switch').click()
  await expect(page.getByText(/Your Flow session changed/)).toBeVisible()
  await button('Flow').click()
  await expect(button(heading)).toBeVisible()
  await expect(page.getByRole('button', { name: /Done/ })).toBeEnabled()
})
