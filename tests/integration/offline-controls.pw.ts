import { test, expect, createNote } from './harness'
import { downloadBackup } from './download'

test('inspecting, repairing and disabling offline access preserves the local library and unrelated caches', async ({
  page,
}) => {
  test.setTimeout(180000)
  await page.goto('/#notes')
  const title = 'Offline recovery check'
  await createNote(page, title, 'The same source should survive maintenance.')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Settings').click()
  const snapshot = await downloadBackup(page)
  await button('Enable offline access').click()
  await expect(page.getByText('Ready offline in this browser.', { exact: true })).toBeVisible({
    timeout: 90000,
  })
  const original = await page.evaluate(async () => {
    const key = (await caches.keys()).find((k) => k.startsWith('lumen-static-'))!
    const cache = await caches.open(key)
    const path = '/cover-0.webp'
    const size = (await (await cache.match(path))!.arrayBuffer()).byteLength
    await cache.put(
      path,
      new Response(new Uint8Array(size), { headers: { 'Content-Type': 'image/webp' } }),
    )
    await cache.delete('/cover-1.webp')
    await (await caches.open('unrelated-cache-test')).put('/unrelated', new Response('keep me'))
    return { key, size }
  })
  expect(original.size).toBeGreaterThan(10)
  await button('Check offline files').click()
  await expect(page.getByRole('alert')).toContainText(/2 of \d+ offline files missing or damaged/, {
    timeout: 60000,
  })
  await button('Repair offline files').click()
  await expect(page.getByText('Offline files repaired.')).toBeVisible({ timeout: 90000 })
  await button('Check offline files').click()
  await expect(page.getByText(/Verified \d+ files against this build/)).toBeVisible({ timeout: 60000 })
  expect(
    await page.evaluate(async ({ key }) => {
      const cache = await caches.open(key)
      const bytes = new Uint8Array(await (await cache.match('/cover-0.webp'))!.arrayBuffer())
      return bytes.byteLength > 0 && bytes.some((b) => b !== 0) && !!(await cache.match('/cover-1.webp'))
    }, original),
  ).toBe(true)
  await button('Disable offline access').click()
  await button('Cancel').click()
  await expect(button('Check offline files')).toBeVisible()
  await button('Disable offline access').click()
  await button('Remove offline files').click()
  await expect(page.getByText(/Offline copy removed/)).toBeVisible()
  const state = await page.evaluate(async () => ({
    keys: await caches.keys(),
    unrelated: await (await caches.match('/unrelated'))?.text(),
    registration: !!(await navigator.serviceWorker.getRegistration('/')),
  }))
  expect(state.keys).toEqual(['unrelated-cache-test'])
  expect(state.unrelated).toBe('keep me')
  expect(state.registration).toBe(false)
  await page.reload()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await button('Settings').click()
  await expect(button('Enable offline access')).toBeVisible()
  const copy = await downloadBackup(page)
  expect(copy.data).toEqual(snapshot.data)
})
