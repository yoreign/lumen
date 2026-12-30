import type { Page } from '@playwright/test'
import { expect, goToDesk, test } from './harness'
import { exportBackup } from '../../src/backup'
import { blank } from '../../src/seed'
import type { Note } from '../../src/types'
import { downloadBackup } from './download'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const filter = (p: Page) => p.getByRole('combobox', { name: 'Filter connections' })
const hits = (p: Page) => p.getByRole('group', { name: 'Compare with' })
const note = (id: string, title: string, body: string, links: string[] = []): Note => ({
  id,
  title,
  body,
  tags: [],
  links,
  created: 1,
  updated: 1,
})
const topic = 'Photovoltaic cells'
const ideas = [
  note('power', 'Solar energy', 'Generating electricity with sunlight.', ['skip']),
  note('panels', topic, 'Rooftop panels convert light to electrical power.'),
  note('skip', 'Solar electricity', 'Generating electricity with sunlight.'),
  note('back', 'Same source', 'Solar energy and electricity.', ['power']),
  note(
    'irrelevant',
    'Evening routine',
    'When an orchestra plays together, the musicians watch the conductor.',
  ),
]
async function setup(p: Page) {
  await goToDesk(p)
  await btn(p, 'Settings').click()
  const file = await exportBackup({ ...blank(), notes: ideas }, async () => {
    throw Error('No attachments expected')
  })
  await p
    .getByLabel('Backup file')
    .setInputFiles({
      name: 'solar.lumen',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(await file.arrayBuffer()),
    })
  await btn(p, 'Restore backup').click()
  await expect(p.getByText('Backup loaded', { exact: true })).toBeVisible()
  await p.goto('/#discover/power')
  await expect(filter(p)).toBeVisible()
}
test('meaning search surfaces different wording, skips both link directions and never sends note text or records decisions', async ({
  page: p,
}) => {
  const remote: string[] = [],
    binary: string[] = []
  p.on('request', (req) => {
    const url = new URL(req.url())
    if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1' && url.hostname !== 'localhost')
      remote.push(req.url())
    if (url.pathname.endsWith('.bin')) binary.push(req.url())
  })
  await setup(p)
  await expect(hits(p)).not.toContainText(topic)
  expect(binary).toEqual([])
  await filter(p).selectOption('meaning')
  await expect(hits(p).locator('strong').first()).toHaveText(topic)
  await expect(hits(p)).not.toContainText('Solar electricity')
  await expect(hits(p)).not.toContainText('Same source')
  await expect(p.getByRole('region', { name: 'Why this pair?' })).toContainText(
    'on-device English model',
  )
  expect(binary.map((url) => new URL(url).pathname)).toEqual(['/potion-en-v1.bin'])
  await filter(p).selectOption('all')
  await filter(p).selectOption('meaning')
  await expect(hits(p)).toContainText(topic)
  expect(binary.length).toBe(1)
  expect(remote).toEqual([])
  await btn(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(data.notes).toEqual(ideas)
  expect(data.cards).toHaveLength(0)
  expect(data.noteHistory ?? []).toHaveLength(0)
})
test('blocked module workers keep the bundled local fallback available', async ({ page: p }) => {
  await p.addInitScript(() => {
    Object.defineProperty(globalThis, 'Worker', {
      configurable: true,
      value: class {
        constructor() {
          throw Error('Worker unavailable')
        }
      },
    })
  })
  await setup(p)
  await filter(p).selectOption('meaning')
  await expect(hits(p).locator('strong').first()).toHaveText(topic)
})
test('missing model files leave the ordinary discovery list and manual link editor available', async ({
  page: p,
}) => {
  await p.route('**/potion-en-v1.bin', (route) => route.abort())
  await p.goto('/#discover/idea-3')
  await filter(p).selectOption('meaning')
  await expect(p.getByText('The local model could not open', { exact: true })).toBeVisible()
  await filter(p).selectOption('suggestions')
  await expect(hits(p).getByRole('button').first()).toBeVisible()
})
test('in a map, changing from a slow semantic scan to manual links discards stale results', async ({
  page: p,
}) => {
  await p.goto('/#maps')
  await btn(p, 'Try sample train').click()
  await p.keyboard.press('u')
  const dlg = p.getByRole('dialog')
  let done!: () => void
  const ready = new Promise<void>((resolve) => {
    done = resolve
  })
  await p.route('**/potion-en-v1.bin', async (r) => {
    await ready
    await r.continue()
  })
  const request = p.waitForRequest('**/potion-en-v1.bin')
  await btn(p, 'By meaning').click()
  await request
  await btn(p, 'Elsewhere').click()
  await p.getByRole('textbox', { name: 'Filter possible links' }).fill('Working memory')
  const matches = dlg.getByRole('group', { name: 'Possible links' })
  await expect(matches.getByRole('button')).toHaveCount(1)
  const loaded = p.waitForResponse('**/potion-en-v1.bin')
  done()
  await loaded
  await expect(matches).toContainText('Working memory')
  await expect(btn(p, 'Elsewhere')).toHaveAttribute('aria-pressed', 'true')
  await p.getByRole('textbox', { name: 'Filter possible links' }).clear()
  await btn(p, 'By meaning').click()
  await expect(matches.getByRole('button').first()).toBeVisible()
  await btn(p, 'Describe and link').click()
  await expect(btn(p, 'Save link')).toBeDisabled()
  await btn(p, 'Cancel').click()
})
