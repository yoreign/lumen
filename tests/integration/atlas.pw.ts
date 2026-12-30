import { createNote, expect, test } from './harness'

test('connect an isolated note, trace a two-hop path, then follow the connection in Notes', async ({
  page,
}) => {
  await page.goto('/#notes')
  await createNote(page, 'A retrieval experiment', 'What changes if I test myself first?')
  await page.getByRole('button', { name: 'Show in Connections' }).click()
  const panel = page.getByRole('main').getByRole('complementary')
  await expect(panel.getByRole('heading', { name: 'A retrieval experiment' })).toBeVisible()
  await panel.getByRole('button', { name: 'Connect', exact: true }).click()
  const search = page.getByRole('textbox', { name: 'Find in Connections' })
  await search.fill('Retrieval practice')
  await search.press('Enter')
  await expect(panel.getByRole('button', { name: 'Retrieval practice', exact: true })).toBeVisible()
  await panel.getByRole('button', { name: 'Follow train of thought' }).click()
  await search.fill('The spacing effect')
  await search.press('Enter')
  await expect(panel.getByRole('heading', { name: /Train of thought .*2 steps/ })).toBeVisible()
  for (const title of ['A retrieval experiment', 'Retrieval practice', 'The spacing effect']) {
    await expect(panel.getByRole('button', { name: title, exact: true })).toBeVisible()
  }
  await panel.getByRole('button', { name: 'Isolate' }).click()
  await expect(page.getByRole('button', { name: 'The spacing effect' })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Open main note' }).click()
  await page.reload()
  const note = page.getByRole('article')
  await note.getByRole('button', { name: 'Retrieval practice', exact: true }).click()
  await expect(note.getByRole('button', { name: 'A retrieval experiment', exact: true })).toBeVisible()
})

test('manual node positions persist across reloads and can be reset', async ({ page }) => {
  await page.goto('/#atlas')
  const node = page.getByRole('button', { name: 'Retrieval practice', exact: true })
  await expect(node).toBeInViewport()
  const bounds = await node.boundingBox()
  if (!bounds) throw new Error('Expected a visible note on the map')
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 30, y + 10, { steps: 6 })
  await page.mouse.up()
  const reset = page.getByRole('button', { name: 'Reset layout' })
  await expect(reset).toBeVisible()
  await expect.poll(async () => (await node.boundingBox())?.x).toBeCloseTo(bounds.x + 30, 0)
  await page.reload()
  await reset.click()
  await expect(reset).toHaveCount(0)
  await page.reload()
  await expect(node).toBeInViewport()
  await expect(reset).toHaveCount(0)
})

test('mind map branches remain connected when returning to the network layout', async ({ page }) => {
  await page.goto('/#atlas')
  await page.getByRole('button', { name: 'Mind map layout' }).click()
  const panel = page.getByRole('main').getByRole('complementary')
  const original = await panel.getByRole('heading', { level: 1 }).innerText()
  await panel.getByRole('button', { name: 'Build on this idea' }).click()
  const branch = 'Comparing spaced recall with rereading'
  await page.getByRole('textbox', { name: 'Note title' }).fill(branch)
  await page
    .getByRole('textbox', { name: 'Note', exact: true })
    .fill('Make both groups read the same text.')
  await page.keyboard.press('Control+Enter')
  await expect(
    panel.getByRole('button', { name: branch + ' Built on this idea', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Network layout' }).click()
  await panel.getByRole('button', { name: branch + ' Built on this idea', exact: true }).click()
  await expect(panel.getByRole('heading', { name: branch })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Continues from ' + original })).toBeVisible()
  await panel.getByRole('button', { name: 'Open main note' }).click()
  await expect(page.getByRole('article')).toContainText(original)
})

test.describe('compact touch layout', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('touch opens a note and a path returns its result to the bottom panel', async ({ page }) => {
    await page.goto('/#atlas')
    await page.getByRole('button', { name: 'Retrieval practice', exact: true }).tap()
    const panel = page.getByRole('main').getByRole('complementary')
    await expect(panel.getByRole('heading', { name: 'Retrieval practice' })).toBeVisible()
    await panel.getByRole('button', { name: 'Follow train of thought' }).tap()
    await expect(panel).toHaveCount(0)
    await page.getByRole('button', { name: 'Retrieval cues', exact: true }).tap()
    await expect(panel.getByRole('heading', { name: /Train of thought .*1 step/ })).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Retrieval cues' })).toBeVisible()
  })
})
