import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, goToDesk, test } from './harness'
import { withBlockedWrite } from './blocked'
import { downloadBackup } from './download'

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
const next = String(Number(version.split('.')[0]) + 1) + '.0.0'
const offer = { state: 'available', release: next, hash: 'b'.repeat(64), size: 16_000_000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const panel = (page: Page) => page.getByRole('region', { name: 'Lumen updates' })

async function fixture(page: Page) {
  const events: string[] = []
  const state = {
    status: { state: 'ready' },
    check: offer as { state: string },
    install: { state: 'unverified' },
  }
  await page.route('**/api/updates**', async (route) => {
    const request = route.request()
    const pathname = new URL(request.url()).pathname
    const key =
      pathname === '/api/updates' ? 'status' : pathname === '/api/updates/check' ? 'check' : 'install'
    events.push(key)
    expect(request.method()).toBe(key === 'status' ? 'GET' : 'POST')
    expect(request.postData()).toBeNull()
    const headers = request.headers()
    expect(headers['x-lumen-update']).toBe('1')
    if (key === 'install') {
      expect(headers['x-lumen-version']).toBe(next)
      expect(headers['x-lumen-digest']).toBe(offer.hash)
    }
    await route.fulfill({ json: { version, build: 'a'.repeat(18), ...state[key] } })
  })
  return { events, state }
}
async function open(page: Page) {
  await button(page, 'Settings').click()
  await button(page, 'Updates').click()
}
async function check(page: Page) {
  await button(page, 'Check for updates').click()
  await expect(panel(page)).toContainText(next + ' is available')
}

test('checking is explicit, handles network and integrity errors and never auto-reloads', async ({
  page,
}) => {
  const { events, state } = await fixture(page)
  await goToDesk(page)
  await page.keyboard.press('Control+k')
  const input = page.getByRole('textbox', { name: 'Search workspace' })
  await input.fill('Check for updates')
  await input.press('Enter')
  await expect(button(page, 'Updates')).toHaveAttribute('aria-current', 'location')
  await expect(button(page, 'Check for updates')).toBeInViewport()
  expect(events).toEqual(['status'])
  for (const [key, text] of [
    ['unpublished', 'No stable release'],
    ['unreachable', 'Couldn’t reach GitHub'],
    ['incompatible', 'newer launcher'],
    ['current', 'up to date'],
  ]) {
    state.check = { state: key }
    await button(page, 'Check for updates').click()
    await expect(panel(page)).toContainText(text)
    await expect(button(page, 'Install update')).toHaveCount(0)
  }
  state.check = offer
  await page.setViewportSize({ width: 320, height: 568 })
  await check(page)
  await expect(button(page, 'Install update')).toBeInViewport()
  expect(await panel(page).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    report.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([])
  await button(page, 'Install update').click()
  await expect(panel(page)).toContainText('could not be verified')
  await expect(button(page, 'Reload Lumen')).toHaveCount(0)
  expect(events.filter((x) => x === 'install')).toHaveLength(1)
  await expect(page).toHaveTitle('Desk · Lumen')
})

test('an unfinished draft prevents installation or a reload while preserving the note', async ({
  page,
}) => {
  const { events, state } = await fixture(page)
  await goToDesk(page)
  await page.keyboard.press('n')
  const title = page.getByLabel('Note title', { exact: true })
  await title.fill('Private draft')
  await page.keyboard.press('Escape')
  await open(page)
  await check(page)
  await expect(button(page, 'Install update')).toBeDisabled()
  await expect(panel(page)).toContainText('unfinished drafts')
  await page.keyboard.press('Escape')
  state.status = { state: 'ready', ...{ version: next } }
  await open(page)
  await expect(button(page, 'Reload Lumen')).toBeDisabled()
  await page.keyboard.press('Escape')
  await button(page, 'New').click()
  await page.getByRole('button', { name: /^Resume main note/ }).click()
  await expect(title).toHaveValue('Private draft')
  expect(events).not.toContain('install')
})

test('a save in progress or an active review keeps the current workspace intact during an update', async ({
  page,
}) => {
  const { events } = await fixture(page)
  await goToDesk(page)
  await page.keyboard.press('n')
  const title = page.getByLabel('Note title', { exact: true })
  await title.fill('Saving a private note')
  await withBlockedWrite(page, async () => {
    await title.press('Control+Enter')
    await expect(page.getByText('Saving… Keep this tab open.')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Saving a private note/ })).toBeVisible()
    await open(page)
    await check(page)
    await expect(button(page, 'Install update')).toBeDisabled()
    await expect(panel(page)).toContainText('finish saving')
  })
  await expect(button(page, 'Install update')).toBeEnabled()
  await page.keyboard.press('Escape')
  await page.goto('/#review')
  await expect(button(page, 'Show answer')).toBeVisible()
  await open(page)
  await check(page)
  await expect(button(page, 'Install update')).toBeDisabled()
  await expect(panel(page)).toContainText('Finish or leave this review')
  expect(events).not.toContain('install')
})

test('reconnecting to a launcher never reloads a newer tab into an older version', async ({ page }) => {
  const { events, state } = await fixture(page)
  state.status = { state: 'ready', ...{ version: '0.1.0' } }
  await goToDesk(page)
  await open(page)
  await expect(panel(page)).toContainText('newer than the local launcher')
  await expect(button(page, 'Reload Lumen')).toHaveCount(0)
  state.status = { state: 'ready' }
  await button(page, 'Retry connection').click()
  await expect(button(page, 'Check for updates')).toBeEnabled()
  expect(events).toEqual(['status', 'status'])
})

test('closing Settings during a pending update check cancels the requested reload', async ({ page }) => {
  const { events, state } = await fixture(page)
  state.status = { state: 'ready', ...{ version: next } }
  await goToDesk(page)
  await open(page)
  await expect(button(page, 'Back up first')).toBeEnabled()
  let release!: () => void
  const hold = new Promise<void>((done) => {
    release = done
  })
  await page.route(
    '**/api/updates',
    async (route) => {
      await hold
      await route.fallback()
    },
    { times: 1 },
  )
  const started = page.waitForRequest('**/api/updates')
  await button(page, 'Reload Lumen').click()
  await started
  await expect(panel(page)).toContainText('Close Settings to cancel')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Control+k')
  const search = page.getByRole('textbox', { name: 'Search workspace' })
  await search.fill('Continue studying')
  const response = page.waitForResponse('**/api/updates')
  release()
  await (await response).finished()
  await search.press('End')
  await expect(search).toHaveValue('Continue studying')
  await expect(search).toBeFocused()
  expect(events).toEqual(['status', 'status'])
})

test('a failed pre-update backup offers recovery beside the error and keeps readable files', async ({
  page,
}) => {
  const { events } = await fixture(page)
  // Simulate one unreadable book without changing the stored library.
  await page.addInitScript(() => {
    const get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (key) {
      return get.call(this, this.name === 'books' && key === 'guide-0' ? 'missing' : key)
    }
  })
  await goToDesk(page)
  await open(page)
  await check(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, 'Back up first').click()
  await expect(panel(page)).toContainText('Book file unavailable')
  await expect(panel(page).getByRole('button', { name: 'Download recovery copy' })).toBeVisible()
  await expect(page.getByText(/Book file unavailable/)).toHaveCount(1)
  const copy = await downloadBackup(page, 'Download recovery copy')
  expect(copy.file.name).toBe('Lumen-recovery.lumen')
  expect(copy.data.books.map((book) => book.id).sort()).toEqual(['guide-1', 'guide-2'])
  expect(copy.data.notes.length).toBeGreaterThan(0)
  await expect(panel(page)).toContainText('Unavailable files were left out')
  await expect(button(page, 'Install update')).toBeEnabled()
  expect(events).toEqual(['status', 'check'])
})
