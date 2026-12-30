import { expect, test, goToDesk, createNote } from './harness'

const inline = String.raw`\(x^2\)`
const answer = String.raw`\[\frac{d}{dx} x^2 = 2x\]`
const matrix = String.raw`$$
\begin{pmatrix}
a & b \\
c & d
\end{pmatrix}
$$`

test('insert a formula, preview it, review by typing and undo a grade', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.goto('/#cards')
  await page.getByRole('button', { name: 'Create flashcard', exact: true }).click()
  const front = page.getByLabel('Front', { exact: true })
  const back = page.getByLabel('Back', { exact: true })
  await front.fill('A $5 notebook or $12 pen?')
  await expect(page.locator('.lc-equation-preview')).toHaveCount(0)
  expect(requests.filter((url) => /\/(?:KaTeX_|engine-)/.test(url))).toEqual([])
  await front.fill('x^2')
  await front.selectText()
  await front.press('Alt+=')
  await expect(front).toHaveValue(inline)
  const preview = page.getByRole('group', { name: 'Front equation preview' })
  await expect(preview.locator('.katex math')).toHaveCount(1)
  await front.fill('Differentiate ' + inline)
  await page.getByRole('button', { name: 'Insert equation on back' }).click()
  await expect(back).toHaveValue(inline)
  await expect(back).toBeFocused()
  await back.fill(answer)
  await expect(
    page.getByRole('group', { name: 'Back equation preview' }).locator('.katex-display'),
  ).toBeVisible()
  await back.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await page.reload()
  await page.getByRole('textbox', { name: 'Search flashcards' }).fill('Differentiate')
  const row = page.getByRole('button', { name: /Differentiate/ })
  await expect(row.locator('.katex')).toBeVisible()
  await row.click()
  await expect(page.locator('.lc-expanded .katex-display')).toBeVisible()
  await page.getByRole('button', { name: 'Review flashcard' }).click()
  const session = page.getByRole('region', { name: 'Review', exact: true })
  await expect(session.locator('h1 .katex')).toBeVisible()
  await expect(session.locator('.katex-display')).toHaveCount(0)
  await page.keyboard.press('t')
  const attempt = session.getByRole('textbox', { name: 'Your answer' })
  await attempt.fill(String.raw`\(2x\)`)
  await attempt.press('Enter')
  await expect(session.locator('.lc-response .katex')).toBeVisible()
  await expect(session.locator('.lc-answer-copy .katex-display')).toBeVisible()
  await page.keyboard.press('4')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await page.keyboard.press('z')
  await expect(session.locator('.katex')).toHaveCount(3)
  await page.keyboard.press('3')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
})

test('notes keep code and prices literal, render matrices locally and show unsupported commands as text', async ({
  page,
}) => {
  const outside: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('example.invalid')) outside.push(request.url())
  })
  await page.goto('/#notes')
  const blocked = [
    String.raw`\(\unknownCommand{x}\)`,
    String.raw`\(\href{https://example.invalid}{x}\)`,
    String.raw`\[\includegraphics{https://example.invalid/image.png}\]`,
    String.raw`\(\htmlClass{unsafe}{test}\)`,
  ]
  await createNote(
    page,
    'Quadratic forms',
    [
      '**Square** ' + inline + ' for $20 or $30.',
      '`' + inline + '`',
      matrix,
      '```tex\n' + answer + '\n```',
      ...blocked,
    ].join('\n\n'),
  )
  const prose = page.locator('.prose')
  await expect(prose.locator('.katex')).toHaveCount(2)
  await expect(prose.locator('.katex-display math mtable')).toHaveCount(1)
  await expect(prose.locator('strong')).toHaveText('Square')
  await expect(prose).toContainText('$20 or $30')
  await expect(prose.locator('code')).toHaveText([inline, answer])
  await expect(prose.locator('.lm-raw')).toHaveText(blocked)
  await expect(prose.locator('a,img,.unsafe')).toHaveCount(0)
  expect(outside).toEqual([])
})

test('wide display math scrolls independently in the editor and in night review at phone width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
  await page.goto('/#cards')
  await page.getByRole('button', { name: 'Create flashcard', exact: true }).click()
  const sum = '$$' + Array.from({ length: 28 }, (_, i) => 'x_{' + (i + 1) + '}').join(' + ') + '$$'
  await page.getByLabel('Front', { exact: true }).fill('Simplify the sequence ' + sum)
  await page.getByLabel('Back', { exact: true }).fill(String.raw`\[\sum_{i=1}^{28} x_i\]`)
  const preview = page.getByRole('group', { name: 'Front equation preview' })
  await expect(preview.locator('.lm-equation')).toHaveAttribute('tabindex', '0')
  expect(await preview.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await page.keyboard.press('Control+Enter')
  await page.getByRole('textbox', { name: 'Search flashcards' }).fill('Simplify the sequence')
  const row = page.getByRole('button', { name: /Simplify the sequence/ })
  await row.click()
  await expect(row.locator('.katex-display')).toBeVisible()
  await expect(row.locator('.lm-equation[tabindex]')).toHaveCount(0)
  expect(await row.locator('.lm-equation').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  )
  await page.getByRole('button', { name: 'Review now 1', exact: true }).click()
  const heading = page.locator('.lc-question h1')
  await expect(heading.locator('.lm-equation')).toHaveAttribute('tabindex', '0')
  expect(await heading.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await page.keyboard.press('Space')
  await expect(page.locator('.lc-answer-copy .katex-display')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Good/ })).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('3')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
})

test('the first formula renders from the offline cache after a cold reload', async ({
  context,
  page,
}) => {
  test.setTimeout(150_000)
  await goToDesk(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Enable offline access' }).click()
  await expect(page.getByText('Ready offline in this browser.')).toBeVisible({ timeout: 90_000 })
  await context.setOffline(true)
  try {
    await page.reload()
    expect(await page.evaluate(() => navigator.onLine)).toBe(false)
    await page
      .getByRole('navigation', { name: 'Workspace' })
      .getByRole('button', { name: 'Main notes' })
      .click()
    await createNote(page, 'Local equations', answer)
    await expect(page.locator('.prose .katex-display')).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(async () => {
          await document.fonts.ready
          return [...document.fonts].some(
            (font) => font.family.includes('KaTeX_') && font.status === 'loaded',
          )
        }),
      )
      .toBe(true)
  } finally {
    await context.setOffline(false)
  }
})
