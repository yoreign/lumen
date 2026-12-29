import { expect, test, goToDesk } from './harness'
import { exportBackup } from '../../src/backup'
import { blank } from '../../src/seed'

test('expand a hub, reconstruct a sample and zoom into the live overview without rendering every label', async ({
  page,
}) => {
  const data = blank()
  data.notes = Array.from({ length: 400 }, (_, i) => ({
    id: 'node-' + i,
    title: i ? 'Current ' + i : 'Ocean circulation',
    body: 'Where is energy transferred?',
    links: i ? ['node-0'] : [],
    tags: ['Systems'],
    created: i,
    updated: i,
  }))
  const file = await exportBackup(data, async () => {
    throw Error('No files expected')
  })
  await goToDesk(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page
    .getByLabel('Backup file')
    .setInputFiles({
      name: 'Study.lumen',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(await file.arrayBuffer()),
    })
  await page.getByRole('dialog').getByRole('button', { name: 'Restore backup' }).click()
  await page.getByRole('button', { name: 'Open Atlas' }).click()
  const pane = page.getByRole('main').getByRole('complementary')
  const nodes = page.locator('.atlas-node')
  await expect(nodes).toHaveCount(17)
  await page.getByRole('button', { name: 'Next page of map branches' }).click()
  await expect(nodes.filter({ hasText: 'Current 17' })).toBeVisible()
  await page.keyboard.press('q')
  const dialog = page.getByRole('dialog')
  const input = dialog.getByRole('textbox', { name: 'Recalled ideas' })
  await input.fill('Current 399')
  await input.press('Control+Enter')
  await expect(dialog.getByRole('status')).toContainText('1 of 12')
  await expect(dialog.getByRole('button', { name: /Current 399/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await dialog.getByRole('button', { name: 'Next group' }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Network layout' }).click()
  await expect(nodes).toHaveCount(0)
  const canvas = page.locator('.atlas-overview')
  await expect(canvas).toBeInViewport()
  // Use a painted pixel in a note marker as the target. Coordinates remain
  // independent of screen size, pixel density and the current map zoom.
  const target = await canvas.evaluate((el: HTMLCanvasElement) => {
    const { width: w, height: h } = el
    const pixels = el.getContext('2d')!.getImageData(0, 0, w, h).data
    for (let y = Math.floor(h * 0.35); y < h * 0.65; y++) {
      for (let x = Math.floor(w * 0.28); x < w * 0.72; x++) {
        const p = 4 * (y * w + x)
        if (pixels[p + 3] === 255 && pixels[p + 1] > pixels[p] + 40)
          return { x: (x * el.clientWidth) / w, y: (y * el.clientHeight) / h }
      }
    }
    throw Error('Missing topic marker')
  })
  await page.locator('.map-plane').click({ position: target })
  await expect(pane.getByRole('heading', { level: 1 })).toHaveText(/^Current /)
  await expect(nodes.first()).toBeVisible()
  expect(await nodes.count()).toBeLessThan(160)
  await page.keyboard.press('0')
  await expect(nodes).toHaveCount(0)
  await page.keyboard.press('/')
  const search = page.getByRole('textbox', { name: 'Find in map' })
  await search.fill('Current 39')
  await search.press('Enter')
  await expect(pane.getByRole('heading', { level: 1 })).toHaveText('Current 39')
  await expect(nodes.filter({ hasText: /^Current 39$/ })).toBeInViewport()
})
