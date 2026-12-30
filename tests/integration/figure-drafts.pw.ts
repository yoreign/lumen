import type { Page } from '@playwright/test'
import { createCard } from '../../src/recall/scheduler'
import { blank } from '../../src/seed'
import { fixtureArchive } from '../backup-fixture'
import { downloadBackup } from './download'
import { expect, test } from './harness'

const id = 'card-in-both'
const imageId = 'fig-in-both'
const question = 'What is the background color?'
const edited = 'What color surrounds the white square?'
const clue = 'One square on a colored ground.'
const description = 'A white square on red.'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const front = (page: Page) => page.getByLabel('Front', { exact: true })
const editor = (page: Page) => page.getByRole('region', { name: 'Flashcard image' })
const copies = (page: Page) =>
  page.evaluate(
    () => Object.keys(sessionStorage).filter((key) => key.startsWith('lumen-tab-figure-v1-')).length,
  )

async function diagram(page: Page, color: string, width = 150) {
  const png = await page.evaluate(
    ({ color, width }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = 100
      const context = canvas.getContext('2d')!
      context.fillStyle = color
      context.fillRect(0, 0, width, 100)
      context.fillStyle = '#fff'
      context.fillRect(55, 30, 40, 40)
      return canvas.toDataURL().split(',')[1]
    },
    { color, width },
  )
  return { name: 'square.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }
}

async function library(page: Page, color: string, prompt = question) {
  const { buffer: bytes } = await diagram(page, color)
  const data = blank()
  data.cards = [
    createCard({
      id,
      front: prompt,
      back: 'A color',
      flagged: true,
      figure: { id: imageId, width: 150, height: 100, masks: [] },
    }),
  ]
  const blob = await fixtureArchive(data, { [imageId]: new Blob([new Uint8Array(bytes)]) })
  const file = {
    name: 'colors.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await blob.arrayBuffer()),
  }
  return { file, bytes }
}

async function restore(page: Page, { file }: Awaited<ReturnType<typeof library>>, blocked = false) {
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles(file)
  await expect(page.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await button(page, 'Restore backup').click()
  if (blocked)
    await expect(page.getByRole('heading', { name: 'Finish your diagram draft first' })).toBeVisible()
  else await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
}

async function setup(page: Page) {
  await page.goto('/#cards')
  const source = await library(page, 'red')
  await restore(page, source)
  await page.keyboard.press('g')
  await page.keyboard.press('c')
  await page.getByRole('button', { name: new RegExp('What is the background') }).click()
  await button(page, 'Edit').click()
  await expect(editor(page).locator('img')).toBeVisible()
  return source
}

async function edit(page: Page) {
  await front(page).fill(edited)
  await page.getByLabel('Back', { exact: true }).fill('Red')
  await button(page, 'Add mask').click()
  await page.keyboard.press('ArrowRight')
  await page.getByLabel('Clues before reveal').fill(clue)
  await page.getByLabel('Image description').fill(description)
  await page.keyboard.press('Escape')
}

async function resume(page: Page) {
  await page.getByRole('button', { name: /^Resume flashcard/ }).click()
  await expect(front(page)).toHaveValue(edited)
  await expect(page.getByLabel('Clues before reveal')).toHaveValue(clue)
  await expect(page.getByLabel('Image description')).toHaveValue(description)
}

test('an edited saved image detaches from a same-ID restore, retaining exact bytes and edited masks across reload', async ({
  page,
}) => {
  const red = await setup(page)
  await page.keyboard.press('Escape')
  expect(await copies(page)).toBe(0)
  await button(page, 'Edit').click()
  await edit(page)
  const blue = await library(page, 'blue')
  await restore(page, blue)
  await page.reload()
  await button(page, 'New').click()
  await resume(page)
  await expect(page.getByRole('heading', { name: 'Create flashcard' })).toBeVisible()
  await expect(button(page, 'Mask 1')).toBeVisible()
  await expect(editor(page).locator('img')).toBeVisible()
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  expect(await copies(page)).toBe(0)
  await button(page, 'Settings').click()
  const { data, files } = await downloadBackup(page)
  expect(data.cards).toHaveLength(2)
  const saved = data.cards.find((card) => card.front === edited)!
  expect(saved.id).not.toBe(id)
  expect(saved.flagged).toBeUndefined()
  expect(saved.back).toBe('Red')
  expect(saved.figure).toMatchObject({ cue: clue, description, masks: [{ x: expect.closeTo(0.39) }] })
  expect(saved.figure!.id).not.toBe(imageId)
  expect(Buffer.from(await files[saved.figure!.id].arrayBuffer())).toEqual(red.bytes)
  expect(Buffer.from(await files[imageId].arrayBuffer())).toEqual(blue.bytes)
})

test('a separate tab can replace the library without changing the earlier draft image', async ({
  page,
  context,
}) => {
  const red = await setup(page)
  await edit(page)
  await expect.poll(() => copies(page)).toBe(1)
  const other = await context.newPage()
  await other.goto('/#cards')
  await restore(other, await library(other, 'blue', 'A changed question in another tab'))
  await page.bringToFront()
  await page.reload()
  await button(page, 'New').click()
  await resume(page)
  await expect(page.getByRole('heading', { name: 'Create flashcard' })).toBeVisible()
  await expect(editor(page).locator('img')).toHaveAttribute(
    'src',
    'data:image/png;base64,' + red.bytes.toString('base64'),
  )
  await button(page, 'Cancel').click()
  expect(await copies(page)).toBe(0)
})

test('a full tab keeps the draft in memory, blocks replacement, and lets the learner finish first', async ({
  page,
}) => {
  const red = await setup(page)
  await page.evaluate(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('lumen-tab-figure-v1-')) throw new DOMException('Full', 'QuotaExceededError')
      return set.call(this, key, value)
    }
  })
  await edit(page)
  const blue = await library(page, 'blue')
  await restore(page, blue, true)
  await button(page, 'Open drafts').click()
  await resume(page)
  await expect(page.getByRole('heading', { name: 'Edit flashcard' })).toBeVisible()
  await expect(editor(page).locator('img')).toHaveAttribute(
    'src',
    'data:image/png;base64,' + red.bytes.toString('base64'),
  )
  await button(page, 'Save flashcard').click()
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await button(page, 'Settings').click()
  const { data, files } = await downloadBackup(page)
  expect(data.cards).toHaveLength(1)
  expect(data.cards[0]).toMatchObject({ id, front: edited, flagged: true })
  expect(Buffer.from(await files[data.cards[0].figure!.id].arrayBuffer())).toEqual(red.bytes)
  await page.keyboard.press('Escape')
  await restore(page, blue)
})

test('a missing private image keeps its masks for explicit reattachment and refuses a mismatched replacement', async ({
  page,
}) => {
  await setup(page)
  await edit(page)
  await expect.poll(() => copies(page)).toBe(1)
  await page.evaluate(() => {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith('lumen-tab-figure-v1-')) sessionStorage.removeItem(key)
  })
  await restore(page, await library(page, 'blue'), true)
  await button(page, 'Open drafts').click()
  await resume(page)
  await expect(page.getByText(/original image is missing/)).toBeVisible()
  await expect(button(page, 'Save flashcard')).toBeDisabled()
  await page.keyboard.press('Control+Enter')
  await expect(front(page)).toBeVisible()
  await page.getByLabel('Image file').setInputFiles(await diagram(page, 'red', 200))
  await expect(page.getByText(/dimensions differ/)).toBeVisible()
  await page.getByLabel('Image file').setInputFiles(await diagram(page, 'red'))
  await expect(editor(page).locator('img')).toBeVisible()
  await expect(button(page, 'Mask 1')).toBeVisible()
  await expect(page.getByLabel('Clues before reveal')).toHaveValue(clue)
  await button(page, 'Save flashcard').click()
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
})
