import { exportBackup } from '../../src/backup'
import { newMap } from '../../src/maps/model'
import { blank } from '../../src/seed'
import { publish } from '../../src/studio/model'
import { downloadBackup } from './download'
import { expect, goToDesk, test } from './harness'

test('a restored map can practice and schedule the latest synthesis even without any steps', async ({
  page,
}) => {
  const board = newMap('Ice and light', 'hub')
  const first = publish(
    blank(),
    { ...board, draft: 'Snow reflects sunlight.' },
    {
      title: 'Snow',
      question: 'What reflects sunlight?',
      includeOutline: false,
    },
  )
  const latest = publish(
    first.data,
    { ...board, draft: 'Open water absorbs more sunlight than ice.' },
    {
      title: 'Water',
      question: 'What happens when the ice melts?',
      includeOutline: false,
    },
  )
  const [old, current] = latest.data.cards
  const extra = { ...current, id: 'extra', front: 'What is the difference between water and ice?' }
  const data = { ...latest.data, dailyNew: 1, cards: [old, current, extra] }
  const backup = await exportBackup(data, async () => new Blob())
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await goToDesk(page)
  await button('Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'ice.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await backup.arrayBuffer()),
  })
  await button('Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.keyboard.press('g')
  await page.keyboard.press('a')
  await page.getByRole('button', { name: /Ice and light.*0 main notes/ }).click()
  await expect(page.getByRole('heading', { name: 'Choose your first main note' })).toBeVisible()
  await expect(button('Review 1')).toBeEnabled()
  await expect(button('Practice 2')).toBeEnabled()
  await page.keyboard.press('Shift+r')
  const practice = page.getByRole('region', { name: 'Practice', exact: true })
  await expect(practice.getByRole('heading')).toHaveText(current.front)
  await page.keyboard.press('b')
  await expect(practice.getByRole('heading')).toHaveText(extra.front)
  await page.keyboard.press('Escape')
  await expect(button('Review 1')).toBeEnabled()
  await page.keyboard.press('r')
  const review = page.getByRole('region', { name: 'Review', exact: true })
  await expect(review.getByRole('heading')).toHaveText(current.front)
  await expect(review.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '1')
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(page.getByRole('region', { name: 'Review summary' })).toContainText(
    '1 new flashcard in reserve',
  )
  await button('Done').click()
  await expect(button('Review 0')).toBeDisabled()
  await expect(button('Practice 2')).toBeEnabled()
  await button('Settings').click()
  const saved = (await downloadBackup(page)).data
  expect(saved.logs.map((log) => log.cardId)).toEqual([current.id])
  expect(saved.boards![0].structure!.steps).toEqual([])
})
