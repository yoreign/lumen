import type { Page } from '@playwright/test'
import { mockCodex as mock } from './coach-fixture'
import { scannedPdf } from '../reader/fixtures'
import { createNote, expect, test } from './harness'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const card = { question: 'What can happen after a delay?', answer: 'Overcorrection.' }
const reason = 'Both discuss retrieval cues.'

async function openCard(page: Page) {
  await page.goto('/#reader/guide-1')
  await expect(button(page, 'Select text')).toBeVisible()
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('c')
  await expect(field(page, 'Back')).toHaveValue('A delayed response can lead to overcorrection.')
  await button(page, 'Draft with AI').click()
}
test('ChatGPT sign-in and excerpt review use no inference. A card is editable and undoable', async ({
  page,
}) => {
  const sent = await mock(page, () => ({ answer: card.answer }))
  await page.goto('/')
  await button(page, 'Settings').click()
  await expect(page.getByRole('region', { name: 'AI assistance' })).toContainText('Connected to Codex')
  await button(page, 'Check connection').click()
  await page.keyboard.press('Escape')
  await openCard(page)
  await field(page, 'Front').fill('Original question')
  await expect(button(page, 'Generate draft')).toBeDisabled()
  await page.getByRole('combobox', { name: 'Draft', exact: true }).selectOption('back')
  await expect(page.locator('.model-input')).not.toContainText('Original question')
  await page.getByRole('checkbox', { name: 'Include my front in this request' }).check()
  await expect(page.locator('.model-input')).toContainText('Original question')
  await expect(page.locator('.model-panel')).toContainText('OpenAI')
  expect(sent).toHaveLength(0)
  await button(page, 'Generate draft').click()
  await expect(button(page, 'Apply to back')).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(sent[0].url()).toMatch(/\/card$/)
  expect(sent[0].postDataJSON()).toEqual({
    text: 'A delayed response can lead to overcorrection.',
    question: 'Original question',
    side: 'back',
  })
  await expect(field(page, 'Front')).toHaveValue('Original question')
  await button(page, 'Apply to back').click()
  await expect(field(page, 'Front')).toHaveValue('Original question')
  await expect(field(page, 'Back')).toHaveValue(card.answer)
  await button(page, 'Undo changes').click()
  await expect(field(page, 'Front')).toHaveValue('Original question')
})

test('an edited draft drops stale results, unsafe answers stay out of the editor', async ({ page }) => {
  let finish!: () => void
  const hold = new Promise<void>((resolve) => {
    finish = resolve
  })
  let slow = true
  const sent = await mock(page, async () => {
    if (slow) {
      await hold
      return card
    }
    return { ...card, answer: '<img src=invalid>' }
  })
  await openCard(page)
  await button(page, 'Generate draft').click()
  await expect.poll(() => sent.length).toBe(1)
  await field(page, 'Front').fill('New question')
  await expect(button(page, 'Generate draft')).toBeVisible()
  finish()
  slow = false
  await page.getByRole('combobox', { name: 'Draft', exact: true }).selectOption('both')
  await button(page, 'Generate draft').click()
  await expect(page.locator('.model-panel')).toContainText('No usable suggestion')
  await expect(button(page, 'Apply both sides')).toHaveCount(0)
  await expect(field(page, 'Front')).toHaveValue('New question')
})

for (const view of ['discover', 'maps']) {
  test(
    view + ' ranks a local shortlist and reviews an editable link without sending IDs',
    async ({ page }) => {
      const sent = await mock(page, (req) =>
        req.url().endsWith('/rank') ? { slots: ['s1'] } : { slot: 's1', reason },
      )
      if (view === 'discover') {
        await page.goto('/#discover/idea-3')
        await page.getByRole('combobox', { name: 'Filter connections' }).selectOption('meaning')
      } else {
        await page.goto('/#maps')
        await button(page, 'Add sample structure note').click()
        await page.keyboard.press('u')
        await button(page, 'By meaning').click()
      }
      await button(page, 'Rank with AI').click()
      await page.locator('.model-adjust summary').click()
      await field(page, 'Optional instruction').fill('Rank by mechanism.')
      expect(sent).toHaveLength(0)
      await button(page, 'Send to AI').click()
      await button(page, 'Use this ranking').click()
      await expect(button(page, 'Restore local results')).toBeVisible()
      expect(sent[0].postDataJSON().candidates.length).toBeLessThanOrEqual(12)
      expect(sent[0].postDataJSON().instruction).toBe('Rank by mechanism.')
      await button(page, 'Suggest a link with AI').click()
      await page.locator('.model-adjust summary').click()
      await expect(field(page, 'Optional instruction')).toHaveValue('')
      await page.getByRole('combobox', { name: 'Relationship' }).selectOption('Counterexample')
      await field(page, 'Optional instruction').fill('Question the example.')
      await button(page, 'Send to AI').click()
      await button(page, 'Review link').click()
      await expect(page.getByRole('textbox', { name: /Why are these connected/ })).toHaveValue(reason)
      await expect(button(page, 'Save link')).toBeDisabled()
      expect(sent).toHaveLength(2)
      expect(sent[1].postDataJSON().candidates).toHaveLength(1)
      expect(sent[1].postDataJSON()).toMatchObject({
        relationship: 'Counterexample',
        instruction: 'Question the example.',
      })
      for (const req of sent) {
        expect(req.postData()).not.toContain('idea-')
        expect(req.postDataJSON().candidates[0]).toEqual({
          title: expect.any(String),
          body: expect.any(String),
        })
      }
      await button(page, 'Cancel').click()
      if (view === 'maps') {
        // Reviewing a link replaces the map's Find links dialog. Cancel returns to the map.
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await expect(page.getByRole('complementary', { name: 'Selected step' })).toBeVisible()
      } else {
        await button(page, 'Restore local results').click()
        await expect(button(page, 'Rank with AI')).toBeVisible()
      }
    },
  )
}

test('Flow can rank related notes from the current reflection without saving a link', async ({
  page,
}) => {
  const sent = await mock(page, () => ({ slots: ['s1'] }))
  await page.goto('/#notes')
  await createNote(page, 'Remembering ideas', 'Retrieval practice helps us learn.')
  await button(page, 'Study in Flow').click()
  await page.getByRole('button', { name: /Start session/ }).click()
  await page.keyboard.press('Space')
  const draft = field(page, 'Your explanation')
  await draft.fill('Retrieval practice can help you remember a new idea.')
  await draft.press('Control+Enter')
  await page.getByRole('button', { name: /Connect ideas/ }).click()
  await page.keyboard.press('u')
  await button(page, 'By meaning').click()
  await button(page, 'Rank with AI').click()
  await expect(page.locator('.model-input')).toHaveAttribute('open', '')
  await button(page, 'Send to AI').click()
  await button(page, 'Use this ranking').click()
  await expect(button(page, 'Restore local results')).toBeVisible()
  expect(sent[0].postDataJSON().from.body).toContain('Retrieval practice can help')
  await button(page, 'Go back').click()
  await expect(page.getByRole('combobox', { name: 'Connect with another idea' })).toHaveValue('')
})

test('PDF recognition sends only the preview PNG and leaves corrections intact until applied', async ({
  page,
}) => {
  // WebKit omits a Blob's postDataBuffer in its network inspector. Compare the
  // actual body at the fetch boundary with the full preview in every engine.
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window)
    window.fetch = (url, options) => {
      if (String(url) === '/api/codex/scan') Reflect.set(window, 'lumenTestScanBody', options?.body)
      return fetch(url, options)
    }
  })
  const sent = await mock(page, () => ({ text: 'Ice reflects light.' }))
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(await scannedPdf(page))
  await expect(button(page, 'Capture diagram')).toBeEnabled()
  await button(page, 'Next page').click()
  await button(page, 'Next page').click()
  await button(page, 'Read text from scan').click()
  await button(page, 'Read text').click()
  await expect(button(page, 'Transcribe with AI')).toBeVisible({ timeout: 30000 })
  const text = field(page, 'Check the text')
  await text.fill('Hand correction')
  await button(page, 'Transcribe with AI').click()
  expect(sent).toHaveLength(0)
  await button(page, 'Send to AI').click()
  await expect(button(page, 'Use transcription')).toBeVisible()
  expect(sent[0].url()).toMatch(/\/scan$/)
  expect(sent[0].headers()['content-type']).toBe('image/png')
  const proof = await page.locator('.scan-proof img').evaluate(async (image: HTMLImageElement) => {
    const sent: unknown = Reflect.get(window, 'lumenTestScanBody')
    if (!(sent instanceof Blob)) throw Error('Transcription request is missing its image')
    const preview = new Uint8Array(await (await fetch(image.src)).arrayBuffer())
    const bytes = new Uint8Array(await sent.arrayBuffer())
    return {
      length: bytes.length,
      same: bytes.length === preview.length && bytes.every((b, i) => b === preview[i]),
    }
  })
  expect(proof.length).toBeGreaterThan(0)
  expect(proof.same).toBe(true)
  const wire = sent[0].postDataBuffer()
  if (wire) expect(wire.length).toBe(proof.length)
  await expect(text).toHaveValue('Hand correction')
  await button(page, 'Use transcription').click()
  await expect(text).toHaveValue('Ice reflects light.')
})
