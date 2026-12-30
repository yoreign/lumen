import type { Page } from '@playwright/test'
import { blank } from '../../src/seed'
import { fixtureArchive } from '../backup-fixture'
import { expect, test } from './harness'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const input = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })

async function openCards(page: Page) {
  const data = blank()
  const now = Date.now() - 60_000
  data.cards = Array.from({ length: 41 }, (_, i) => ({
    id: 'station-' + i,
    front: 'Station ' + (i + 1),
    back: 'Read the gauge',
    deck: 'Fieldwork',
    created: now - 3 * 86_400_000 - i,
    updated: now,
    due: now,
  }))
  for (const [i, { id: cardId, deck }] of data.cards.slice(0, 4).entries()) {
    const at = now - i * 60_000
    const log = { cardId, deck, elapsed: 1500 }
    data.logs.push(
      { ...log, id: 'first-' + i, at: at - 2 * 86_400_000, grade: 3 },
      { ...log, id: 'again-' + i, at, grade: 1 },
    )
  }
  const archive = await fixtureArchive(data, {})
  await page.goto('/')
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'fieldwork.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await expect(page.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.keyboard.press('g')
  await page.keyboard.press('c')
  await expect(button(page, 'Insights')).toBeVisible()
  return page.locator('.lc-prompt')
}

test('repair delayed misses from the keyboard, including actions inside an expanded row', async ({
  page,
}) => {
  const rows = await openCards(page)
  await button(page, 'Insights').click()
  await button(page, 'See 4 missed flashcards · 24h+').click()
  await expect(rows.first()).toBeFocused()
  await page.keyboard.press('j')
  await page.keyboard.press('j')
  const third = rows.nth(2)
  await expect(third).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(third).toHaveAttribute('aria-expanded', 'true')
  const edit = button(page, 'Edit')
  await edit.press('j')
  await expect(rows.nth(3)).toBeFocused()
  await edit.press('k')
  await expect(rows.nth(1)).toBeFocused()
  await edit.press('e')
  const front = input(page, 'Front')
  await expect(front).toBeFocused()
  await expect(front).toHaveValue('Station 3')
  await front.fill('Station 3 revised')
  await page.keyboard.type(' key')
  await expect(front).toHaveValue('Station 3 revised key')
  await page.keyboard.press('Control+Enter')
  await expect(third).toBeFocused()
  await expect(third).toContainText('Station 3 revised key')
  await expect(third).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Enter')
  await expect(third).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('e')
  await expect(front).toHaveValue('Station 3 revised key')
  await page.keyboard.press('Escape')
  await expect(third).toBeFocused()
  await expect(page.getByLabel('Filter by status')).toHaveValue('Delayed misses')
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog')).toContainText('Edit focused flashcard')
  await input(page, 'Find a shortcut').press('e')
  await expect(input(page, 'Find a shortcut')).toHaveValue('e')
  await expect(front).toHaveCount(0)
})

test('E is scoped to cards and follows the nearest remaining search result across page changes', async ({
  page,
}) => {
  const rows = await openCards(page)
  await page.locator('.lc-deck-open').press('e')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('/')
  const search = input(page, 'Search flashcards')
  await page.keyboard.type('station')
  await expect(search).toHaveValue('station')
  await button(page, 'Next').click()
  await search.press('Enter')
  await expect(rows.first()).toContainText('Station 41')
  await page.keyboard.press('e')
  await input(page, 'Front').fill('Last stop')
  await page.keyboard.press('Control+Enter')
  await expect(rows.last()).toBeFocused()
  await expect(rows.last()).toContainText('Station 40')
  await page.keyboard.press('k')
  await page.keyboard.press('e')
  await expect(input(page, 'Front')).toHaveValue('Station 39')
  await input(page, 'Front').fill('Penultimate stop')
  await page.keyboard.press('Control+Enter')
  await expect(rows.last()).toBeFocused()
  await expect(rows.last()).toContainText('Station 40')
  await search.fill('station 40')
  await rows.first().click()
  await button(page, 'Edit').click()
  await input(page, 'Front').fill('Rain gauge')
  await page.keyboard.press('Control+Enter')
  await expect(rows).toHaveCount(0)
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('station 40')
  await page.keyboard.press('e')
  await expect(search).toHaveValue('station 40e')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
