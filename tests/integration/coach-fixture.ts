import { expect, type Page, type Request } from '@playwright/test'

export async function mockCodex(
  page: Page,
  reply: (req: Request) => object | Promise<object>,
  status = 'ready',
) {
  const sent: Request[] = []
  await page.addInitScript(() => {
    Reflect.deleteProperty(globalThis, 'LanguageModel')
  })
  await page.route('**/api/codex**', async (route) => {
    const req = route.request()
    if (req.method() === 'GET') return route.fulfill({ json: { status } })
    sent.push(req)
    expect(req.headers()['x-lumen-codex']).toBe('1')
    expect(req.method()).toBe('POST')
    const json = await reply(req)
    await route.fulfill({ json }).catch(() => {})
  })
  return sent
}
