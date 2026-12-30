import type { Page } from '@playwright/test'
import { expect, test } from './harness'

const model = '**/potion-en-v1.bin'
const filter = (p: Page) => p.getByRole('combobox', { name: 'Filter connections' })
const unavailable = (p: Page) => p.getByRole('heading', { name: 'The local model could not open' })
async function compare(p: Page) {
  await filter(p).selectOption('meaning')
  await expect(p.getByRole('region', { name: 'Why this pair?' })).toContainText(
    'on-device English model',
  )
}

test('the model request uses the same local session and rejects redirects', async ({ page }) => {
  await page.goto('/#discover/idea-3')
  // WebKit hides intercepted cookies and cannot mock 302s. Observe the
  // browser's Request policy while still loading the real model.
  const requests = await page.evaluateHandle(() => {
    const seen: string[][] = []
    const send = window.fetch.bind(window)
    window.fetch = (url, init) => {
      const request = new Request(url, init)
      if (request.url.endsWith('/potion-en-v1.bin')) seen.push([request.credentials, request.redirect])
      return send(url, init)
    }
    return seen
  })
  await compare(page)
  expect(await requests.jsonValue()).toEqual([['same-origin', 'error']])
})

test('a broken 200 response is retried on the next attempt and only valid weights stay cached', async ({
  page,
}) => {
  let requests = 0
  await page.route(model, async (route) => {
    if (++requests === 1)
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Temporary error</p>' })
    await route.continue()
  })
  await page.goto('/#discover/idea-3')
  await filter(page).selectOption('meaning')
  await expect(unavailable(page)).toBeVisible()
  expect(requests).toBe(1)
  await filter(page).selectOption('suggestions')
  await compare(page)
  await page.goto('/#discover/idea-0')
  await expect(page.getByRole('heading', { name: 'Retrieval practice' }).first()).toBeVisible()
  await compare(page)
  expect(requests).toBe(2)
})
