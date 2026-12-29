// npm run build, then node scripts/screens.mjs [compiled directory] [output directory].
// Use a new browser context with no profile, credentials, imports or student history.
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { join } from 'node:path'

const [, , compiled = 'dist', out = 'release/screens'] = process.argv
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
  // Record one uninterrupted trip from a source to an ungraded rehearsal.
  // A separate example profile keeps its new content out of the other trials.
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
  await key('n')
  const note = 'When the score disappears'
  const responseText =
    'Put the score away, play from memory, then check the notes. Following along can hide the places where the score supplies a missing cue.'
  const question = 'How could a musician check whether a passage is memorized?'
  await type('Note title').fill(note)
  await type('Note').fill(responseText)
  await type('Note').press('Control+Enter')
  await btn('Open saved note').waitFor()
  await key('g')
  await key('o')
  await p.getByRole('heading', { name: note, exact: true }).waitFor()
  await key('c')
  await type('Front').fill(question)
  if ((await type('Back').inputValue()) !== responseText)
    throw Error('The note was missing from the new card.')
  await type('Front').press('Control+Enter')
  await btn('Practice saved card').waitFor()
  await key('g')
  await key('o')
  const practice = p.getByRole('region', { name: 'Practice', exact: true })
  await practice.getByText(question, { exact: true }).waitFor()
  await key('Space')
  await practice.getByText(responseText, { exact: true }).waitFor()
  await practice.getByRole('button', { name: note, exact: true }).waitFor()
  await practice.getByRole('button', { name: /The Art of Memory.*§ 4/ }).waitFor()
  await both('Practice')
  await key('3')
  await p.getByText('Your review schedule is unchanged.').waitFor()
  await p.close()
  p = await openPage()
  const modes = [
    ['Desk', 'desk', '.read-card'],
    ['Atlas', 'atlas/idea-0', '.atlas-node'],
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
  await snap('Atlas-night')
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
