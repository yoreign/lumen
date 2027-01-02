// npm run build, then node scripts/screens.mjs [compiled directory] [output directory] [moonlight].
// Use a new browser context with no profile, credentials, imports or student history.
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { join } from 'node:path'

const [, , compiled = 'dist', out = 'release/screens', theme = 'day'] = process.argv
if (!['day', 'moonlight'].includes(theme)) throw Error('Choose day or moonlight')
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['serve.mjs', '--dir', compiled, '--port', '0'], {
  stdio: ['ignore', 'pipe', 'inherit'],
})
const log = createInterface({ input: server.stdout })
const failure = once(server, 'exit').then(() => {
  throw Error('The preview did not start.')
})
let browser
const errors = []
try {
  const [line] = await Promise.race([once(log, 'line'), failure])
  const base = line.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0]
  if (!base) throw Error('Expected an isolated loopback origin')
  const executablePath =
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
    (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
  browser = await chromium.launch({ executablePath })
  const wide = { width: 1440, height: 960 }
  const small = { width: 390, height: 844 }
  const openPage = async (hasTouch = false) => {
    const page = await browser.newPage({
      hasTouch,
      viewport: wide,
      locale: 'en-US',
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text().slice(0, 160))
    })
    page.setDefaultTimeout(35000)
    if (theme === 'moonlight') {
      await page.goto(base + '?theme=moonlight#desk', { waitUntil: 'networkidle' })
      if ((await page.locator('html').getAttribute('data-appearance')) !== theme)
        throw Error('Moonlight not applied')
    }
    return page
  }
  let p = await openPage(true)
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const type = (name) => p.getByRole('textbox', { name, exact: true })
  const key = (name) => p.keyboard.press(name)
  const snap = async (name) => {
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(500)
    await p.screenshot({ path: join(out, name + '.png'), animations: 'disabled', caret: 'hide' })
    console.log(name)
  }
  const both = async (name, onPhone) => {
    await snap(name)
    await p.setViewportSize(small)
    if (onPhone) await onPhone()
    await snap(name + '-mobile')
    await p.setViewportSize(wide)
  }
  const visit = async (route, ready) => {
    await p.goto(base + '#' + route, { waitUntil: 'networkidle' })
    await p.locator(ready).first().waitFor()
  }
  // The field guide uses one uninterrupted reading, recall and writing session.
  // Use a separate fresh profile for the individual workspace screenshots below.
  await visit('reader/guide-0', '.reader h1')
  await key('s')
  await p.getByRole('group', { name: 'Passage actions' }).waitFor()
  const waitForSelection = async (start) => {
    try {
      await p.waitForFunction(
        (text) => window.getSelection()?.toString().trim().replace(/\s+/g, ' ').startsWith(text),
        start,
        { timeout: 6000 },
      )
    } catch {
      throw Error(
        'Expected ' +
          start +
          ' but selected ' +
          (await p.evaluate(() => window.getSelection()?.toString())),
      )
    }
  }
  await waitForSelection('Fluency and familiarity')
  await key('ArrowDown')
  await waitForSelection('The ease of recognizing')
  await key('ArrowDown')
  await waitForSelection('A musician following a score')
  await both('Passage', async () => {
    await key('Escape')
    // Resizing keeps the selected passage in view and may scroll the
    // heading away. Select text starts at the first visible passage.
    await p
      .getByRole('region', { name: 'Reading area' })
      .evaluate((area) => area.scrollTo({ top: 0, behavior: 'instant' }))
    await btn('Select text').tap()
    await waitForSelection('Fluency and familiarity')
    const example = p
      .getByRole('region', { name: 'Reading area' })
      .locator('p')
      .filter({ hasText: 'A musician following a score' })
    const pos = await example.boundingBox()
    if (!pos) throw Error('The selected example was not on screen.')
    await p.touchscreen.tap(pos.x + 36, pos.y + 18)
    await waitForSelection('A musician following a score')
    const sentence = await p.evaluate(() => getSelection()?.toString().replace(/\s+/g, ' ').trim())
    if (sentence !== 'A musician following a score may feel secure until the score disappears.')
      throw Error('The phone selection did not isolate the intended sentence.')
  })
  await key('Shift+h')
  await p.getByText(/Saved to this book’s reference note/).waitFor()
  await p
    .getByRole('group', { name: 'Passage actions' })
    .getByRole('button', { name: 'Flag for Inbox' })
    .click()
  await key('m')
  const responseText =
    'Put the score away, play from memory, then check the notes. Following along can hide a missing cue.'
  const question = 'How could a musician check whether a passage is memorized?'
  const margin = type('Margin comment')
  await margin.fill(responseText)
  await p.locator('.reader-notice').waitFor({ state: 'hidden' })
  await both('Margin')
  await margin.press('Control+Shift+Enter')
  await type('Front').fill(question)
  if ((await type('Back').inputValue()) !== responseText)
    throw Error('The margin comment was missing from the new flashcard.')
  await snap('Card-from-reading')
  await type('Front').press('Control+Enter')
  await btn('Practice saved flashcard').waitFor()
  const jump = async (letter) => {
    await key('g')
    await key(letter)
  }
  await jump('o')
  const practice = p.getByRole('region', { name: 'Practice', exact: true })
  await practice.getByText(question, { exact: true }).waitFor()
  await key('Space')
  await practice.getByText(responseText, { exact: true }).waitFor()
  await practice.getByRole('button', { name: /The Art of Memory.*§ 4/ }).waitFor()
  await both('Practice')
  await key('3')
  await p.getByText('Your review schedule is unchanged.').waitFor()
  await key('Escape')
  await p.getByRole('region', { name: 'Reading area' }).waitFor()
  await jump('i')
  const article = p.getByRole('article')
  await article.getByRole('button', { name: 'Remove flag', exact: true }).waitFor()
  await article.getByText(responseText, { exact: true }).first().waitFor()
  await key('x')
  const idea = 'A score supplies cues'
  await type('Note title').fill(idea)
  const body = type('Note')
  await body.fill(
    'A printed note can supply the next pitch. [[Retrieval practice]] removes the cue so the player can hear which transitions need attention.',
  )
  await both('Develop')
  await body.press('Control+Shift+Enter')
  await btn('Open saved main note').waitFor()
  await jump('o')
  await article.getByRole('heading', { name: idea, exact: true }).waitFor()
  await p.waitForTimeout(3200)
  await both('Main-note')
  await btn('Show in Connections').click()
  await p.locator('.atlas-node').first().waitFor()
  await p.waitForTimeout(1300)
  await both('Claim-network')
  await btn('Mind map layout').click()
  await key('0')
  await both('Claim-mind', async () => key('0'))
  await jump('a')
  await btn('Add sample structure note').click()
  await btn('Add main notes').click()
  await p.getByLabel('Find main notes to add').fill(idea)
  await p.getByRole('dialog').getByRole('button').filter({ hasText: idea }).click()
  await btn('Add 1 main note').click()
  const step = p.getByRole('complementary', { name: 'Selected step' })
  await step.getByRole('heading', { name: idea, exact: true }).waitFor()
  await key('y')
  const reasonField = type('Reason for this place')
  await reasonField.fill('Bring the closing question back to a musician rehearsing a difficult bar.')
  await reasonField.press('Control+Enter')
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  await p.waitForTimeout(2400)
  await p.evaluate(() => document.activeElement.blur())
  await both('Train')
  await key('l')
  // The reference stays under Sources. Only the intentional main-note link
  // belongs in this diagram, so the single destination has no picker.
  await p
    .getByRole('region', { name: 'Note relationships' })
    .getByText('Retrieval practice', { exact: true })
    .waitFor()
  await btn('Fit diagram').click()
  await both('Train-links', () => btn('Fit diagram').click())
  await btn('Think together').click()
  const thought = type('Your explanation')
  await thought.fill(
    'Try the change of key without looking. If I hesitate, I can isolate the exact bar that needs another attempt.',
  )
  await both('Pair')
  await thought.press('Control+Enter')
  await p.getByRole('heading', { name: 'Check your explanation' }).waitFor()
  // Show the complete Save main note action beneath the comparison.
  await p.locator('.bridge-banner').evaluate((banner) => {
    banner.scrollIntoView({ block: 'start', behavior: 'instant' })
    banner.closest('main').scrollBy({ top: -12, behavior: 'instant' })
  })
  await both('Pair-check', () =>
    p.getByRole('main').evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' })),
  )
  const transition = 'A pause reveals where to practice'
  await p.getByLabel(/Claim title/).fill(transition)
  await p.getByLabel('Also make a flashcard').check()
  const cue = type('Flashcard question')
  await cue.fill('How can a pianist identify the bar to rehearse next?')
  const center = async (locator) => locator.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await center(cue)
  await both('Pair-save', () => center(cue))
  await cue.press('Control+Enter')
  await p.getByRole('heading', { name: 'Main note linked to both ideas' }).waitFor()
  await key('w')
  const outline = p.getByRole('region', { name: 'Map outline' })
  await outline.locator('[aria-current="step"]').filter({ hasText: transition }).waitFor()
  await p.waitForTimeout(2900)
  await both('Outline', () => center(outline.locator('li[data-current]')))
  const writing = type('Your synthesis')
  await btn('Hide sources').click()
  await writing.fill(
    'Try the hard passage without the score. Note the first hesitation, then play that transition again.',
  )
  await both('Draft-blind')
  await writing.press('Control+Enter')
  await btn('Hide sources').waitFor()
  await key('w')
  await writing.fill(
    'Close the book when the answer starts to look obvious. A pianist can try the transition without the score. A pause points to the bar to check. Try it once more tomorrow, when the tune is less familiar.',
  )
  // Keep the answer and its entire Save action in the frame at both widths.
  const frameSynthesis = (padding) =>
    btn('Save synthesis').evaluate((button, inset) => {
      const main = button.closest('main')
      main.scrollBy({
        top: button.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom + inset,
        behavior: 'instant',
      })
    }, padding)
  await p.getByRole('main').evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }))
  await frameSynthesis(14)
  await both('Draft', async () => {
    if (await p.locator('.studio-write').isVisible()) await p.locator('.studio-write').click()
    await p.evaluate(() => new Promise(requestAnimationFrame))
    await frameSynthesis(42)
  })
  await writing.press('Control+Enter')
  const back = type('Review answer')
  await back.fill(
    'Remove a cue and try to reproduce the next step. Check the first gap against the source.',
  )
  await center(back)
  await both('Synthesis-card', () => center(back))
  await btn('Save main note and flashcard').click()
  await btn('Open source map').waitFor()
  await p.waitForTimeout(3100)
  await both('Published')
  await btn('Open source map').click()
  await btn('Think').waitFor()
  await key('Shift+R')
  await practice.waitFor()
  await key('Escape')
  await btn('Think').waitFor()
  await p.close()
  p = await openPage()
  const modes = [
    ['Desk', 'desk', '.read-card'],
    ['Connections', 'atlas/idea-0', '.atlas-node'],
    ['Flow', 'flow/idea-0', '.flow-next'],
    ['Studio', 'studio', '.studio-item'],
  ]
  for (const [name, route, ready] of modes) {
    await visit(route, ready)
    await snap(name)
  }
  await p.setViewportSize(small)
  for (const [name, route, ready] of modes) {
    await visit(route, ready)
    await snap(name + '-mobile')
  }
  await p.setViewportSize(wide)
  await visit('tour', '.tour-heading')
  await both('Study-guide')
  await visit('library', '.library-open')
  await snap('Library')
  await visit('reader/guide-0', '.reader h1')
  await both('Reader')
  await visit('notes/idea-0', '.note-detail')
  await snap('Notes')
  await key('x')
  await p.getByRole('dialog').waitFor()
  await snap('Extract')
  await key('Escape')
  await visit('cards', '.lc-deck-grid, .lc-deck, .lc-decks')
  await snap('Flashcards')
  await visit('review', '.lc-question')
  await snap('Review')
  await key('Space')
  await p.locator('.lc-cue').first().waitFor()
  await both('Grade')
  await key('Escape')
  await visit('atlas/idea-0', '.atlas-node')
  await btn('Mind map layout').click()
  await both('Mind-map')
  await btn('Explain a connection (X)')
    .or(p.getByRole('button', { name: /Explain a connection/ }))
    .first()
    .click()
  await p.getByRole('dialog').waitFor()
  await snap('Connection')
  await key('Escape')
  await visit('flow/idea-0', '.flow-next')
  await key('Space')
  await p
    .getByText(/What does a closed book change/)
    .first()
    .waitFor()
  await key('Space')
  const explanation = type('Your explanation')
  await explanation.fill(
    'I would close the book and sketch the argument. If I cannot explain a step, I know where to look when I reopen it.',
  )
  await both('Flow-recall')
  await explanation.press('Control+Enter')
  await p
    .getByText(/What does a closed book change/)
    .first()
    .waitFor()
  await both('Flow-check')
  await visit('studio', '.studio-item')
  await key('Space')
  const writer = type('Your synthesis')
  await writer.fill(
    'I remember two ideas. Try to recall the argument without the text, and revisit it when some of the details have faded.',
  )
  await both('Studio-recall')
  await writer.press('Control+Enter')
  await btn('Hide sources').waitFor()
  await writer.fill(
    'Space out attempts to explain an idea. After each attempt, compare it with the source to catch what felt familiar but was missing. How should I adjust the gap for a difficult topic?',
  )
  await both('Studio-write', async () => {
    await p.locator('.studio-write').click()
    await p.locator('.studio-paper').waitFor()
  })
  await writer.press('Control+Enter')
  await p.getByRole('dialog').waitFor()
  await snap('Studio-save')
  await key('Escape')
  await visit('desk', '.read-card')
  await btn('Settings').click()
  await btn('Night').click()
  await key('Escape')
  await p.evaluate(() => document.activeElement.blur())
  await snap('Desk-night')
  await visit('atlas/idea-0', '.atlas-node')
  await snap('Connections-night')
  await key('q')
  const response = type('Recalled ideas')
  await response.fill('The spacing effect\nFeedback loops\nWhy familiar material feels easier')
  await both('Map-recall-night')
  await response.press('Control+Enter')
  await snap('Map-check-night')
  if (errors.length) throw Error(errors.join('\n'))
} finally {
  await browser?.close()
  log.close()
  server.kill()
}
