import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { downloadBackup } from './download'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const title = 'A changing shoreline'
const premise = 'How can a narrow gap in a frozen lake widen itself?'
const answer = 'Open water absorbs more sunlight than ice, warming the edge.'
const draft =
  answer +
  ' As the gap grows, the larger area of water absorbs more sunlight. Shade can weaken this effect.'
const heading = 'A small dark patch captures more energy.'
const long = heading + ' Could the edge grow faster through the afternoon if the water warms?'

test('a topic heading stays in Studio and the guiding question becomes a concise card', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1366, height: 768 })
  await p.goto('/#notes')
  await btn(p, 'New main note').click()
  const save = btn(p, 'Save main note')
  await expect(save).toBeInViewport({ ratio: 1 })
  await save.click()
  await expect(p.getByText('Give your idea a title or write a note first.')).toBeInViewport({ ratio: 1 })
  await field(p, 'Note').fill(long)
  await field(p, 'Note').press('Control+Enter')
  await expect(p.getByRole('article').getByRole('heading', { name: heading })).toBeVisible()
  await p.keyboard.press('t')
  await btn(p, 'New map').click()
  await field(p, 'Map title').fill(title)
  await field(p, 'Map premise').fill(premise)
  await btn(p, 'Create Topic hub').click()
  await btn(p, 'Write').click()
  await field(p, 'Your synthesis').fill(draft)
  await field(p, 'Your synthesis').press('Control+Enter')
  const submit = btn(p, 'Save main note and flashcard')
  await expect(submit).toBeInViewport({ ratio: 1 })
  await expect(field(p, 'Main note title')).toHaveValue(title)
  await expect(field(p, 'Review question')).toHaveValue(premise)
  const back = field(p, 'Review answer')
  await expect(back).toHaveValue(draft)
  await back.fill('')
  await expect(submit).toBeDisabled()
  await btn(p, 'Use full synthesis').click()
  await expect(back).toHaveValue(draft)
  await back.focus()
  await p.setViewportSize({ width: 320, height: 650 })
  const clearOfFooter = () =>
    back.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <=
        el.closest('form')!.querySelector('.sticky-actions')!.getBoundingClientRect().top - 6,
    )
  await expect.poll(clearOfFooter).toBe(true)
  await field(p, 'Main note title').focus()
  await back.fill(answer)
  await expect.poll(clearOfFooter).toBe(true)
  await expect(submit).toBeInViewport({ ratio: 1 })
  const dialog = p.getByRole('dialog')
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await back.press('Control+Enter')
  const article = p.getByRole('article')
  await expect(article.getByRole('heading', { name: title })).toBeVisible()
  await expect(article).toContainText(draft)
  await expect(article).toContainText(premise)
  const origin = article.getByRole('group', { name: 'Written in Studio' })
  await expect(origin).toBeVisible()
  expect(await origin.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await btn(p, 'Return to Studio').click()
  await expect(field(p, 'Your synthesis')).toHaveValue(draft)
  await btn(p, 'Open saved synthesis').click()
  await p.setViewportSize({ width: 1280, height: 720 })
  await btn(p, 'Open source map').click()
  await expect(btn(p, 'Practice 1')).toBeEnabled()
  await expect(btn(p, 'Review 1')).toBeEnabled()
  await expect(p.getByRole('complementary', { name: 'Selected step' })).toContainText(heading)
  await p.getByRole('navigation', { name: 'Study modes' }).getByRole('button', { name: 'Desk' }).click()
  await expect(btn(p, 'Open in Studio')).toBeVisible()
  await expect(btn(p, 'Continue Studio draft')).toHaveCount(0)
  await btn(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  const note = data.notes.find((n) => n.title === title)!
  expect(data.notes.find((n) => n.title === heading)?.body).toBe(long)
  expect(data.boards?.find((b) => b.title === title)).toMatchObject({ draft, resultId: note.id })
  expect(data.cards.at(-1)).toMatchObject({
    noteId: note.id,
    front: premise,
    back: answer,
    deck: 'Synthesis',
  })
})

test('rewriting the card in Studio guards reload and Back until a deliberate save', async ({
  page: p,
}) => {
  const warns = () =>
    p.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  await p.goto('/#maps')
  await btn(p, 'Add sample structure note').click()
  await btn(p, 'Write').click()
  await field(p, 'Your synthesis').fill(draft)
  await field(p, 'Your synthesis').press('Control+Enter')
  const back = field(p, 'Review answer')
  await expect(back).toHaveValue(draft)
  await expect.poll(warns).toBe(false)
  await back.fill(answer)
  expect(await warns()).toBe(true)
  await p.goBack()
  await expect(p.getByRole('heading', { name: 'Discard changes?' })).toBeVisible()
  expect(await warns()).toBe(true)
  await btn(p, 'Keep editing').click()
  await expect(back).toHaveValue(answer)
  await btn(p, 'Save main note and flashcard').click()
  await expect(btn(p, 'Return to Studio')).toBeVisible()
  await expect.poll(warns).toBe(false)
  await btn(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(data.cards.at(-1)).toMatchObject({ back: answer, deck: 'Synthesis' })
})

test('a topic heading alone does not opt a long synthesis into review', async ({ page: p }) => {
  await p.goto('/#notes/idea-6')
  await expect(btn(p, 'Create flashcard')).toBeVisible()
  await p.keyboard.press('t')
  await btn(p, 'New map').click()
  await field(p, 'Map title').fill(title)
  await btn(p, 'Create Topic hub').click()
  await btn(p, 'Write').click()
  await field(p, 'Your synthesis').fill(draft)
  await field(p, 'Your synthesis').press('Control+Enter')
  const choice = p.getByLabel('Also create a flashcard')
  await expect(choice).not.toBeChecked()
  await choice.check()
  await expect(field(p, 'Review question')).toHaveValue(title)
  await choice.uncheck()
  await btn(p, 'Save main note').click()
  await expect(btn(p, 'Open source map')).toBeVisible()
  await btn(p, 'Settings').click()
  const { data } = await downloadBackup(p)
  expect(data.cards).toHaveLength(12)
})
