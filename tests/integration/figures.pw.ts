import type { Page } from '@playwright/test'
import { expect, test } from './harness'

const front = 'Which line divides the two hemispheres?'
const back = 'The equator'
const description = 'A globe with a horizontal line marking the equator'

async function diagram(page: Page, second = false) {
  const encoded = await page.evaluate((second) => {
    const canvas = document.createElement('canvas')
    canvas.width = second ? 460 : 800
    canvas.height = 440
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#faf7ec'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.fillStyle = second ? '#dcd6fa' : '#d1e8d9'
    ctx.beginPath()
    ctx.arc(0, 0, 180, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#327567'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(0, 0, 82, 180, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#b84f2c'
    ctx.fillRect(-180, -2, 360, 4)
    ctx.fillStyle = 'white'
    ctx.fillRect(-77, -20, 154, 40)
    ctx.fillStyle = '#263438'
    ctx.font = 'bold 30px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Equator', 0, 11)
    return canvas.toDataURL('image/png').split(',')[1]
  }, second)
  return { name: 'Globe.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64') }
}

async function newCard(page: Page) {
  await page.goto('/#cards')
  await page.getByRole('button', { name: 'Create flashcard', exact: true }).click()
  await page.getByLabel('Front', { exact: true }).fill(front)
  await page.getByLabel('Back', { exact: true }).fill(back)
  await page.getByLabel('Deck', { exact: true }).fill('Geography')
  await page.getByLabel('Image file').setInputFiles(await diagram(page))
  const editor = page.getByRole('region', { name: 'Flashcard image' })
  await expect(editor.locator('img')).toBeVisible()
  return editor
}

async function beginReview(page: Page) {
  await page.getByRole('textbox', { name: 'Search flashcards' }).fill(front)
  await page.getByRole('button', { name: 'Review now 1', exact: true }).click()
  const review = page.getByRole('region', { name: 'Review', exact: true })
  await expect(review.getByRole('heading', { name: front })).toBeVisible()
  return review
}

test('keyboard masks survive reload, support description search and stay hidden during typed practice', async ({
  page,
}) => {
  const editor = await newCard(page)
  await editor.getByLabel('Image description').fill(description)
  await editor.getByRole('button', { name: 'Add mask' }).click()
  const mask = editor.getByRole('button', { name: 'Mask 1' })
  await expect(mask).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowDown')
  await expect(editor.getByRole('status')).toContainText('Left 39%, top 43%, width 24%, height 15%')
  await editor.getByRole('button', { name: 'Add mask' }).click()
  await expect(editor.getByRole('button', { name: 'Mask 2' })).toBeFocused()
  await page.keyboard.press('Delete')
  await expect(mask).toBeFocused()
  await page.keyboard.press('Control+z')
  await expect(editor.getByRole('button', { name: 'Mask 2' })).toBeVisible()
  await editor.getByRole('button', { name: 'Undo mask change' }).click()
  await expect(editor.getByRole('button', { name: 'Mask 2' })).toHaveCount(0)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await page.reload()
  await page.getByRole('textbox', { name: 'Search flashcards' }).fill('horizontal line')
  await page.getByLabel('Filter by status').selectOption('With images')
  await page.getByRole('button', { name: /Which line divides/ }).click()
  await expect(page.getByRole('img', { name: description })).toBeVisible()
  await page.getByRole('button', { name: 'Practice', exact: true }).click()
  const session = page.getByRole('region', { name: 'Practice', exact: true })
  await expect(session.getByRole('img', { name: 'Study image with 1 area hidden' })).toBeVisible()
  await expect(session.getByRole('img', { name: description })).toHaveCount(0)
  await expect(session.locator('.lc-mask.is-hidden')).toHaveCount(1)
  await page.keyboard.press('i')
  await expect(session.getByRole('region', { name: 'Enlarged image' })).toBeVisible()
  await page.keyboard.press('i')
  await page.keyboard.press('t')
  const answer = session.getByRole('textbox', { name: 'Your answer' })
  await answer.fill(back)
  await answer.press('Enter')
  await expect(session.getByRole('img', { name: description })).toBeVisible()
  await expect(session.locator('.lc-mask.is-hidden')).toHaveCount(0)
  await page.keyboard.press('4')
  await expect(page.getByText('Your review schedule is unchanged.')).toBeVisible()
})

test('draw, resize and preview masks, then replace a revealed image without reviving it on undo', async ({
  page,
}) => {
  const editor = await newCard(page)
  await editor.getByLabel('Image description').fill(description)
  const layer = editor.locator('.lc-mask-layer')
  await layer.scrollIntoViewIfNeeded()
  const bounds = (await layer.boundingBox())!
  const move = async (x: number, y: number) =>
    page.mouse.move(bounds.x + x * bounds.width, bounds.y + y * bounds.height)
  await move(0.59, 0.56)
  await page.mouse.down()
  await move(0.4, 0.44)
  await page.mouse.up()
  const mask = editor.getByRole('button', { name: 'Mask 1' })
  const grip = (await mask.locator('[data-lc-grip]').boundingBox())!
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await page.mouse.down()
  await move(0.65, 0.6)
  await page.mouse.up()
  expect((await mask.boundingBox())!.width / bounds.width).toBeCloseTo(0.25, 1)
  await editor.getByRole('button', { name: 'Preview' }).click()
  await expect(editor.locator('.lc-mask.is-hidden')).toHaveCount(1)
  await page.keyboard.press('Control+Enter')
  const session = await beginReview(page)
  await page.keyboard.press('Space')
  const first = session.getByRole('img', { name: description })
  await expect(first).toBeVisible()
  const original = await first.getAttribute('src')
  await page.keyboard.press('e')
  await expect(editor.getByRole('button', { name: 'Mask 1' })).toBeVisible()
  await page.getByLabel('Image file').setInputFiles(await diagram(page, true))
  await expect(editor.getByRole('button', { name: 'Mask 1' })).toHaveCount(0)
  await editor.getByLabel('Image description').fill('Replacement globe')
  await editor.getByRole('button', { name: 'Add mask' }).click()
  await page.keyboard.press('Control+Enter')
  await expect(session.getByRole('button', { name: 'Show answer' })).toBeVisible()
  await expect(session.getByRole('img')).not.toHaveAttribute('src', original!)
  await expect(session.locator('.lc-mask.is-hidden')).toHaveCount(1)
  await page.keyboard.press('Space')
  await expect(session.getByRole('img', { name: 'Replacement globe' })).toBeVisible()
  await page.keyboard.press('4')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await page.keyboard.press('z')
  await expect(session.getByRole('img', { name: 'Replacement globe' })).toBeVisible()
  await expect(first).toHaveCount(0)
})

test('pasting an image preserves a fresh draft, rejects malformed replacements and supports removal', async ({
  page,
}) => {
  await page.goto('/#cards')
  await page.getByRole('button', { name: 'Create flashcard', exact: true }).click()
  const frontBox = page.getByLabel('Front', { exact: true })
  await frontBox.evaluate(
    (input, bytes) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File([Uint8Array.from(bytes)], 'paste.png', { type: 'image/png' }))
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: transfer })
      input.dispatchEvent(event)
    },
    Array.from((await diagram(page)).buffer),
  )
  const editor = page.getByRole('region', { name: 'Flashcard image' })
  await expect(editor.locator('img')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.reload()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: /Resume flashcard/ }).click()
  await expect(editor.locator('img')).toBeVisible()
  await expect(frontBox).toHaveValue('')
  await page.getByRole('button', { name: 'Save flashcard' }).click()
  await expect(page.getByRole('alert')).toContainText('both a prompt and an answer')
  const original = await editor.locator('img').getAttribute('src')
  await page
    .getByLabel('Image file')
    .setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('broken') })
  await expect(page.getByText(/Choose a readable PNG/)).toBeVisible()
  expect(await editor.locator('img').getAttribute('src')).toEqual(original)
  await editor.getByRole('button', { name: 'Remove image' }).click()
  await expect(editor).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add image' })).toBeFocused()
})

test.describe('touch cards', () => {
  test.use({ hasTouch: true })
  test('a tap places a mask in night mode at phone width without overflowing the editor or review', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
    await page.setViewportSize({ width: 320, height: 568 })
    const editor = await newCard(page)
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'night')
    const layer = editor.locator('.lc-mask-layer')
    await layer.tap()
    await expect(editor.getByRole('button', { name: 'Mask 1' })).toBeVisible()
    const dialog = page.getByRole('dialog')
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await page.getByRole('button', { name: 'Save flashcard' }).tap()
    const session = await beginReview(page)
    await expect(session.locator('.lc-mask.is-hidden')).toHaveCount(1)
    await session.getByRole('button', { name: 'Show answer' }).tap()
    await expect(session.locator('.lc-mask.is-hidden')).toHaveCount(0)
    await expect(session.getByRole('button', { name: /^Good/ })).toBeInViewport({ ratio: 1 })
    expect(await session.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  })
})
