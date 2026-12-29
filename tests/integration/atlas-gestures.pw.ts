import { expect, test } from './harness'

test('a pen can finish between move samples and another pointer cannot steal its drag', async ({
  page,
}) => {
  // Use the browser's real pointer capture with a pen input type. The release
  // sample is farther along the stroke than the last pointermove.
  await page.addInitScript(() => {
    for (const name of ['pointerdown', 'pointermove', 'pointerup']) {
      window.addEventListener(
        name,
        (event) => {
          const e = event as PointerEvent
          if (e.pointerType !== 'mouse' || !e.isTrusted) return
          Object.defineProperty(e, 'pointerType', { value: 'pen' })
          if (name === 'pointerup') Object.defineProperty(e, 'clientX', { value: e.clientX + 18 })
        },
        true,
      )
    }
  })
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/#atlas')
  const root = page.locator('.atlas-node[aria-pressed="true"]')
  await expect(root).toBeInViewport()
  const before = await root.boundingBox()
  if (!before) throw Error('Expected visible node')
  const x = Math.round(before.x + before.width / 2)
  const y = Math.round(before.y + before.height / 2)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 16, y + 8)
  await page.mouse.up()
  const reset = page.getByRole('button', { name: 'Reset layout', exact: true })
  await expect(reset).toBeVisible()
  const first = await root.boundingBox()
  expect(first!.x - before.x).toBeCloseTo(34, 0)
  expect(first!.y - before.y).toBeCloseTo(8, 0)
  await page.mouse.move(x + 34, y + 8)
  await page.mouse.down()
  await page.mouse.move(x + 44, y + 12)
  await page.locator('.map-plane').evaluate((plane) => {
    for (const type of ['pointermove', 'pointerup'])
      plane.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 5000,
          pointerType: 'mouse',
          clientX: 20,
          clientY: 21,
          isPrimary: true,
          buttons: type === 'pointerup' ? 0 : 1,
          bubbles: true,
        }),
      )
  })
  await page.mouse.move(x + 32, y + 20)
  await page.mouse.up()
  const second = await root.boundingBox()
  expect(second!.x - before.x).toBeCloseTo(50, 0)
  expect(second!.y - before.y).toBeCloseTo(20, 0)
})
