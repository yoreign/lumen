import { test, expect, goToDesk } from './harness'

for (const [shortcut, title, body] of [
  ['n', 'Note title', 'Note'],
  ['a', 'Front', 'Back'],
]) {
  test(
    'first ' + title + ' and Tab preserve fast input with other dialogs still loading',
    async ({ page }) => {
      let release!: () => void
      const delayed = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route(/\/assets\/(Dialogs|Notes)-[\w-]+\.js$/, async (route) => {
        await delayed
        await route.continue()
      })
      await goToDesk(page)
      const field = (name: string) => page.getByRole('textbox', { name, exact: true })
      try {
        await page.keyboard.press(shortcut)
        await page.keyboard.type('A first impression')
        await page.keyboard.press('Tab')
        await page.keyboard.type('Hearing is different from listening.')
        expect(await field(title).count()).toBe(1)
        await expect(field(title)).toHaveValue('A first impression')
        await expect(field(body)).toHaveValue('Hearing is different from listening.')
      } finally {
        release()
      }
      await page.keyboard.press('Escape')
      await page.reload()
      await page.getByRole('button', { name: 'New', exact: true }).click()
      await page
        .getByRole('dialog')
        .getByRole('button', {
          name:
            shortcut === 'n'
              ? /^Resume main note.*A first impression/
              : /^Resume flashcard.*A first impression/,
        })
        .click()
      await expect(field(title)).toHaveValue('A first impression')
      await expect(field(body)).toHaveValue('Hearing is different from listening.')
    },
  )
}
