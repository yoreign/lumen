import type { Page } from '@playwright/test'
import { mockCodex } from './coach-fixture'
import { expect, test } from './harness'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const writing = (p: Page) => p.getByRole('textbox', { name: 'Note', exact: true })
const draft = 'Recall can expose gaps. Rereading can make an idea feel familiar.'
const quote = 'A delayed response can lead to overcorrection.'

async function changeThemes(page: Page, check: (palette: string) => Promise<void>) {
  const settings = await page.context().newPage()
  await settings.goto('/#desk')
  await button(settings, 'Settings').click()
  for (const [choice, scheme, palette] of [
    ['Moonlight', 'light', 'moonlight'],
    ['Night', 'dark', 'night'],
    ['Day', 'light', 'day'],
    ['System', 'dark', 'night'],
    ['System', 'light', 'day'],
    ['Moonlight', 'dark', 'moonlight'],
  ] as const) {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme })
    await button(settings, choice).click()
    await expect(page.locator('html')).toHaveAttribute('data-appearance', palette)
    await check(palette)
  }
}

test('a theme change from another tab preserves the selected passage and its actions', async ({
  page,
}) => {
  const selection = () => page.evaluate(() => window.getSelection()?.toString().trim())
  await page.goto('/#reader/guide-1')
  await expect(button(page, 'Select text')).toBeEnabled()
  await page.keyboard.press('s')
  await page.keyboard.press('ArrowDown')
  await expect.poll(selection).toBe(quote)
  await changeThemes(page, async () => {
    expect(await selection()).toBe(quote)
    await expect(button(page, 'Create flashcard')).toBeInViewport()
  })
})

async function editMainNote(page: Page) {
  await page.goto('/#notes/idea-0')
  await button(page, 'Edit').click()
  await writing(page).fill(draft)
}

test('a theme change from another tab keeps the main note draft and text selection', async ({
  page,
}) => {
  await editMainNote(page)
  const body = writing(page)
  await body.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(11, 17))
  await changeThemes(page, async () => {
    await expect(body).toHaveValue(draft)
    expect(
      await body.evaluate((el: HTMLTextAreaElement) =>
        el.value.slice(el.selectionStart, el.selectionEnd),
      ),
    ).toBe('expose')
  })
})

test('a theme change leaves a Codex review intact without submitting the draft again', async ({
  page,
}) => {
  const question = 'Would each claim still work if you linked to it separately?'
  const sent = await mockCodex(page, () => ({ question }))
  await editMainNote(page)
  await button(page, 'Review main note').click()
  await button(page, 'Send to Codex').click()
  const reply = page.locator('.model-result')
  await expect(reply).toContainText(question)
  await changeThemes(page, async () => {
    await expect(writing(page)).toHaveValue(draft)
    await expect(reply).toContainText(question)
    await expect(button(page, 'Suggest a title')).toBeVisible()
    expect(sent).toHaveLength(1)
  })
})

test('the selected branch stays in place and uses the active theme in Connections', async ({ page }) => {
  await page.goto('/#atlas')
  await button(page, 'Original branches').click()
  const node = page.locator('.atlas-node[aria-pressed=true]')
  const title = node.locator('.node-title')
  await expect(node).toHaveCount(1)
  const label = (await title.innerText()).trim()
  expect(label).toBeTruthy()
  const colors = new Map<string, string>()
  await changeThemes(page, async (palette) => {
    await expect(title).toHaveText(label)
    const pair = await node.evaluate((el) => {
      const style = getComputedStyle(el)
      return [style.color, style.backgroundColor].join(' on ')
    })
    if (colors.has(palette)) expect(pair).toBe(colors.get(palette))
    colors.set(palette, pair)
  })
  expect(new Set(colors.values()).size).toBe(3)
})
