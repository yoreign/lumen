import type { Page } from '@playwright/test'
import { downloadBackup } from './download'
import { expect, test } from './harness'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const answer = (p: Page) => field(p, 'Your explanation')
const review = (p: Page) => p.getByRole('heading', { name: 'Check your explanation' })
const explanation = 'Closing the book removes cues that make an idea feel familiar.'

async function begin(p: Page) {
  await p.goto('/#maps')
  await button(p, 'Add sample structure note').click()
  await expect(button(p, 'Think')).toBeEnabled()
  await p.keyboard.press('f')
  await expect(answer(p)).toBeVisible()
}

async function checkSource(p: Page) {
  await button(p, 'The Art of Memory · Section 4').click()
  await expect(p.getByRole('region', { name: 'Citation preview' })).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(review(p)).toBeFocused()
}

test('checking a citation returns to the same comparison and saves a single claim and cue before writing', async ({
  page: p,
}) => {
  await begin(p)
  const studio = p.url().replace('#bridge/', '#studio/')
  const title = 'Recognition depends on external cues'
  const question = 'Why close the book before explaining?'
  await p.keyboard.press('Space')
  await p.keyboard.type('w j k')
  await expect(answer(p)).toHaveValue('w j k')
  await answer(p).fill(explanation)
  await p.keyboard.press('Escape')
  // With focus back on the page, holding the shortcut must only compare.
  await p.keyboard.down('Control')
  await p.keyboard.down('Enter')
  await expect(review(p)).toBeFocused()
  await p.keyboard.down('Enter')
  await p.keyboard.up('Enter')
  await p.keyboard.up('Control')
  await p.getByLabel(/Claim title/).fill(title)
  await p.getByLabel('Also make a flashcard').check()
  await field(p, 'Flashcard question').fill(question)
  await checkSource(p)
  await expect(answer(p)).toHaveValue(explanation)
  await expect(p.getByLabel(/Claim title/)).toHaveValue(title)
  await expect(field(p, 'Flashcard question')).toHaveValue(question)
  await review(p).blur()
  await p.keyboard.press('Meta+Enter')
  await expect(p.getByRole('heading', { name: 'Main note linked to both ideas' })).toBeVisible()
  await p.keyboard.press('w')
  await expect(p).toHaveURL(studio)
  await expect(p.getByRole('region', { name: 'Map outline' }).locator('[aria-current]')).toContainText(
    title,
  )
  await button(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  const claims = data.notes.filter((n) => n.body === explanation)
  expect(claims).toMatchObject([{ title, question, links: ['idea-3', 'idea-0'] }])
  expect(data.cards.filter((c) => c.back === explanation)).toMatchObject([
    { noteId: claims[0].id, front: question },
  ])
})

test('edited evidence requires a fresh comparison without losing a drafted answer or question', async ({
  page: p,
}) => {
  await begin(p)
  const change = 'Familiarity and successful recall can diverge.'
  const question = 'When does familiarity give a misleading signal?'
  await answer(p).fill(explanation)
  await p.keyboard.press('Control+Enter')
  await button(p, 'Flashcard only').click()
  await field(p, 'Flashcard question').fill(question)
  await button(p, 'Fluency and familiarity').click()
  await button(p, 'Edit').click()
  await field(p, 'Note').fill(change)
  await p.keyboard.press('Control+Enter')
  await expect(p.getByText('Main note saved', { exact: true })).toBeVisible()
  await p.goBack()
  await expect(p.getByText(/These ideas changed/)).toBeVisible()
  await expect(answer(p)).toHaveValue(explanation)
  await expect(review(p)).toHaveCount(0)
  await p.keyboard.press('Control+Enter')
  await expect(review(p)).toBeFocused()
  await expect(p.getByText(change, { exact: true })).toBeVisible()
  await expect(field(p, 'Flashcard question')).toHaveValue(question)
  await expect(button(p, 'Create flashcard')).toBeVisible()
  await checkSource(p)
  await expect(p.getByText(change, { exact: true })).toBeVisible()
})

test('a new pair or visit starts blind, and controls outside the response keep their own keys', async ({
  page: p,
}) => {
  await begin(p)
  await p.getByRole('combobox', { name: 'First idea' }).press('Control+Enter')
  await expect(review(p)).toHaveCount(0)
  await button(p, 'Find a limit').click()
  await button(p, 'Compare notes').click()
  await button(p, 'Link').click()
  // A comparison is possible before writing. It creates no empty recovery draft.
  await checkSource(p)
  await expect(field(p, 'Relationship')).toBeVisible()
  await button(p, 'Hide notes').click()
  await expect(answer(p)).toBeFocused()
  await expect(button(p, 'Find a limit')).toHaveAttribute('aria-pressed', 'true')
  await answer(p).fill(explanation)
  await p.keyboard.press('Control+Enter')
  await p.keyboard.press('j')
  await expect(answer(p)).toHaveValue('')
  await p.keyboard.press('k')
  await expect(answer(p)).toHaveValue(explanation)
  await expect(review(p)).toHaveCount(0)
  await p.keyboard.press('Control+Enter')
  await expect(review(p)).toBeFocused()
  await p.keyboard.press('Escape')
  await expect(button(p, 'Think')).toBeEnabled()
  await p.keyboard.press('f')
  await expect(answer(p)).toHaveValue(explanation)
  await expect(review(p)).toHaveCount(0)
})
