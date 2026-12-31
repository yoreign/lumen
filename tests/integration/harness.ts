import { test as browserTest, expect, type Page } from '@playwright/test'

/** Throw on unhandled page errors even if the last visible action appeared to work. */
export const test = browserTest.extend<{ runtimeChecks: void }>({
  runtimeChecks: [
    async ({ page }, use) => {
      const errors: Error[] = []
      page.on('pageerror', (error) => errors.push(error))
      await use()
      expect(errors.map((error) => error.stack || error.message)).toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

export async function goToDesk(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Desk', exact: true })).toBeVisible()
}

export async function createNote(page: Page, title: string, body: string) {
  await page.getByRole('button', { name: 'New main note', exact: true }).first().click()
  await page.getByRole('textbox', { name: 'Note title' }).fill(title)
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill(body)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

export async function openWorkspace(page: Page, name: string | RegExp) {
  if (await page.evaluate(() => matchMedia('(max-width: 900px)').matches))
    await page.getByRole('button', { name: 'Toggle sidebar' }).click()
  await page
    .getByRole('navigation', { name: 'Workspace', exact: true })
    .getByRole('button', { name, exact: typeof name === 'string' })
    .click()
}
