import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { downloadBackup } from './download'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const input = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const quote = 'A delayed response can lead to overcorrection.'
const question = 'What might happen if a response is delayed?'
const answer = 'It can lead to overcorrection.'
const reason = 'Both ideas examine how a learner uses a cue.'
type Mode = 'available' | 'downloadable' | 'unavailable' | 'slow' | 'invalid'
type Probe = { calls: number; closed: number; messages: string[]; stopped: number }
const inspect = (p: Page) => p.evaluate(() => (window as unknown as { probe: Probe }).probe)

// No model is installed or downloaded in CI. This simulates the browser's
// Prompt API contract, including a provider that ignores abort signals.
async function install(page: Page, mode: Mode = 'available') {
  await page.addInitScript(
    ({ mode, question, answer, reason }) => {
      const probe: Probe = { calls: 0, closed: 0, messages: [], stopped: 0 }
      Object.assign(window, { probe })
      Object.defineProperty(window, 'LanguageModel', {
        configurable: true,
        value: {
          async availability() {
            return mode === 'slow' || mode === 'invalid' ? 'available' : mode
          },
          async create({ signal }: { signal: AbortSignal }) {
            probe.calls++
            signal.addEventListener('abort', () => {
              probe.stopped++
            })
            return {
              async prompt(message: string) {
                probe.messages.push(message)
                if (mode === 'slow') await new Promise((r) => setTimeout(r, 1800))
                if (mode === 'invalid')
                  return JSON.stringify({ question: '<script>bad()</script>', answer })
                return JSON.stringify(
                  'candidates' in JSON.parse(message) ? { slot: 's1', reason } : { question, answer },
                )
              },
              destroy() {
                probe.closed++
              },
            }
          },
        },
      })
    },
    { mode, question, answer, reason },
  )
}
async function passage(page: Page, mode: Mode = 'available') {
  await install(page, mode)
  await page.goto('/#reader/guide-1')
  await expect(btn(page, 'Select text')).toBeVisible()
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString().trim())).toBe(quote)
  await page.keyboard.press('c')
  await expect(input(page, 'Back')).toHaveValue(quote)
  return { front: input(page, 'Front'), back: input(page, 'Back') }
}

test('a browser suggestion uses only an excerpt and the current edit, then awaits review, undo and save', async ({
  page,
}) => {
  const { front, back } = await passage(page)
  const own = 'What is the consequence?'
  await front.fill(own)
  await btn(page, 'Draft with AI').click()
  const side = page.getByRole('combobox', { name: 'Draft', exact: true })
  await expect(btn(page, 'Generate draft')).toBeDisabled()
  await side.selectOption('back')
  await expect(page.locator('.model-input')).not.toContainText(own)
  await page.getByRole('checkbox', { name: 'Include my front in this request' }).check()
  await expect(page.locator('.model-input')).toContainText(quote)
  await expect(page.locator('.model-input')).toContainText(own)
  expect((await inspect(page)).calls).toBe(0)
  await btn(page, 'Generate draft').click()
  await expect(btn(page, 'Apply to back')).toBeVisible()
  await expect(front).toHaveValue(own)
  await expect(back).toHaveValue(quote)
  const state = await inspect(page)
  expect(state.calls).toBe(1)
  expect(state.closed).toBe(1)
  expect(JSON.parse(state.messages[0])).toEqual({ text: quote, question: own, side: 'back' })
  await btn(page, 'Apply to back').click()
  await expect(back).toBeFocused()
  await expect(front).toHaveValue(own)
  await expect(back).toHaveValue(answer)
  await btn(page, 'Undo changes').click()
  await expect(front).toHaveValue(own)
  await expect(back).toHaveValue(quote)
  await btn(page, 'Draft with AI').click()
  await side.selectOption('both')
  await btn(page, 'Generate draft').click()
  await btn(page, 'Apply both sides').click()
  await front.press('Control+Enter')
  await expect(btn(page, 'Practice saved flashcard')).toBeVisible()
  await btn(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.cards.at(-1)).toMatchObject({
    front: question,
    back: answer,
    source: { bookId: 'guide-1', quote },
  })
  expect(data.logs).toEqual([])
})

test('the browser model needs a separate decision to download even after opening the preview', async ({
  page,
}) => {
  const { front } = await passage(page, 'downloadable')
  await btn(page, 'Draft with AI').click()
  const confirm = btn(page, 'Download model and continue')
  await expect(confirm).toHaveAccessibleDescription(/several GB/)
  expect(await inspect(page)).toMatchObject({ calls: 0, closed: 0, messages: [] })
  await btn(page, 'Draft with AI').click()
  await btn(page, 'Draft with AI').click()
  await expect(confirm).toBeVisible()
  expect((await inspect(page)).calls).toBe(0)
  await confirm.click()
  await expect(btn(page, 'Apply to front')).toBeVisible()
  await expect(front).toHaveValue('')
})

test('editing during a request cancels it even when the model ignores cancellation', async ({
  page,
}) => {
  const { front, back } = await passage(page, 'slow')
  await btn(page, 'Draft with AI').click()
  await btn(page, 'Generate draft').click()
  await expect.poll(async () => (await inspect(page)).messages.length).toBe(1)
  await front.fill('I have a different question.')
  await expect.poll(async () => await inspect(page)).toMatchObject({ stopped: 1, closed: 1 })
  await page.getByRole('combobox', { name: 'Draft', exact: true }).selectOption('front')
  await btn(page, 'Generate draft').click()
  await btn(page, 'Stop request').click()
  await expect(page.locator('.model-panel')).toContainText('Request stopped.')
  await expect.poll(async () => await inspect(page)).toMatchObject({ stopped: 2, closed: 2 })
  await expect(btn(page, 'Apply to front')).toHaveCount(0)
  await expect(front).toHaveValue('I have a different question.')
  await expect(back).toHaveValue(quote)
})

for (const mode of ['unavailable', 'invalid'] as const) {
  test('offline card ideas work with an ' + mode + ' model', async ({ page }) => {
    const { front } = await passage(page, mode)
    await btn(page, 'Draft with AI').click()
    if (mode === 'invalid') await btn(page, 'Generate draft').click()
    await expect(page.locator('.model-panel')).toContainText(
      mode === 'invalid' ? 'No usable suggestion' : 'offline suggestions',
    )
    await expect(btn(page, 'Apply to front')).toHaveCount(0)
    await btn(page, 'Draft with AI').click()
    await btn(page, 'Quick templates').click()
    await btn(page, 'Use template').click()
    await expect(front).toHaveValue('What can a delayed response lead to?')
  })
}

test('a suggested connection is editable, cancelable and saved as one directed link revision', async ({
  page,
}) => {
  await install(page)
  await page.goto('/#discover/idea-3')
  await btn(page, 'Suggest a link with AI').click()
  const run = page.getByRole('button', { name: /^(Compare \d+ main notes|Look for a connection)$/ })
  await page.getByText('Review input excerpts', { exact: true }).press('Enter')
  await expect(page.locator('.model-input')).toHaveAttribute('open', '')
  await run.click()
  const review = btn(page, 'Review link')
  await expect(review).toBeVisible()
  const data = JSON.parse((await inspect(page)).messages[0])
  expect(data.from.title).toBe('Fluency and familiarity')
  expect(data.candidates.length).toBeLessThanOrEqual(6)
  expect(data.candidates[0]).toEqual({ title: expect.any(String), body: expect.any(String), slot: 's1' })
  await review.click()
  const dlg = page.getByRole('dialog')
  await expect(dlg).toContainText(data.candidates[0].title)
  await expect(btn(page, 'Save link')).toBeDisabled()
  await btn(page, 'Cancel').click()
  await expect(dlg).toHaveCount(0)
  await review.click()
  await input(page, 'Relationship').fill('can obscure')
  const why = page.getByRole('textbox', { name: /Why are these connected/ })
  await expect(why).toHaveValue(reason)
  const edited = 'These can compete for the same cue.'
  await why.fill(edited)
  await btn(page, 'Save link').click()
  await expect(dlg).toHaveCount(0)
  await btn(page, 'Settings').click()
  const saved = (await downloadBackup(page)).data
  const from = saved.notes.find((n) => n.id === 'idea-3')!
  const to = saved.notes.find((n) => n.title === data.candidates[0].title)!
  expect(from.links).toContain(to.id)
  expect(from.descriptions).toContainEqual({ to: to.id, label: 'can obscure', reason: edited })
  expect(saved.noteHistory?.filter((item) => item.note.id === from.id)).toHaveLength(1)
  expect(saved.cards).toHaveLength(12)
})

test('one Draft with AI uses the connector in Settings, respects Off across tabs and cancels work on switch', async ({
  page,
}) => {
  const remote: string[] = []
  await page.context().route('**/api/codex**', async (route) => {
    const request = route.request()
    if (request.method() === 'GET') return route.fulfill({ json: { status: 'ready' } })
    remote.push(request.postData()!)
    return route.fulfill({ json: { question } })
  })
  const { front, back } = await passage(page, 'slow')
  const draft = btn(page, 'Draft with AI')
  await expect(draft).toHaveCount(1)
  await expect(page.getByRole('button', { name: /On-device AI|Draft with Codex|Use idea/ })).toHaveCount(
    0,
  )
  await draft.click()
  await expect(page.locator('.card-drafting')).toContainText('OpenAI')
  const settings = await page.context().newPage()
  await install(settings)
  await settings.goto('/#desk')
  await btn(settings, 'Settings').click()
  const picker = settings.getByRole('combobox', { name: 'AI connector' })
  await expect(picker).toHaveValue('codex')
  await picker.selectOption('browser')
  await expect(draft).toHaveAttribute('aria-expanded', 'false')
  await draft.click()
  await expect(page.locator('.card-drafting')).toContainText('stays on this device')
  await btn(page, 'Generate draft').click()
  await expect.poll(async () => (await inspect(page)).calls).toBe(1)
  await picker.selectOption('off')
  await expect(draft).toHaveCount(0)
  await expect.poll(async () => (await inspect(page)).stopped).toBe(1)
  await expect(btn(page, 'Quick templates')).toBeVisible()
  await expect(front).toHaveValue('')
  await expect(back).toHaveValue(quote)
  await settings.reload()
  await btn(settings, 'Settings').click()
  await expect(picker).toHaveValue('off')
  expect(remote).toEqual([])
  await picker.selectOption('codex')
  await draft.click()
  await btn(page, 'Generate draft').click()
  await expect(btn(page, 'Apply to front')).toBeVisible()
  expect(remote.map((body) => JSON.parse(body))).toEqual([{ side: 'front', text: quote }])
  await expect(front).toHaveValue('')
  await btn(page, 'Apply to front').click()
  await expect(front).toHaveValue(question)
  await expect(btn(page, 'Save flashcard')).toBeVisible()
})
