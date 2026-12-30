import { fixtureArchive } from './backup-fixture'
import { expect, it } from 'vitest'
import { seed } from '../src/seed'
import { gradeCard } from '../src/recall/fsrs'
import { tomorrow } from '../src/recall/scheduler'
import { laterToday, minutes } from '../src/planning'
import { exportBackup, parseBackup } from '../src/backup'

it('shows only later scheduled steps before local midnight, respecting bury and suspension', () => {
  const now = new Date(2026, 11, 29, 20).getTime()
  const {
    data: { cards },
  } = seed()
  const { card } = gradeCard(cards[0], 1, now)
  const later = laterToday(
    [
      { ...card, due: now },
      { ...card, due: now + 1300 },
      { ...card, due: tomorrow(now) },
      { ...card, due: tomorrow(now) - 1 },
      { ...card, due: now - 40, buriedUntil: now + 2100 },
      { ...card, suspended: true, due: now + 100 },
      { ...cards[1], due: now + 300 },
    ],
    now,
  )
  expect(later).toEqual({ count: 3, first: now + 1300 })
  expect(minutes(13)).toBe('5 min')
  expect(minutes(719)).toBe('4 hr')
  expect(minutes(721)).toBe('4 hr 1 min')
})

it('keeps limit and introduction flags in full backups, including pause and unlimited', async () => {
  const { data, files } = seed()
  const initial = gradeCard(data.cards[0], 1)
  const again = gradeCard(initial.card, 3, initial.card.due)
  data.logs = [initial.log, again.log]
  for (const dailyNew of [undefined, null, 0, 87, 999]) {
    const copy = await parseBackup(await exportBackup({ ...data, dailyNew }, async (key) => files[key]))
    expect(copy.data.dailyNew).toBe(dailyNew)
    expect(copy.data.logs.map((l) => l.introduced)).toEqual([true, false])
  }
  for (const dailyNew of [-1, 1.3, 1000]) {
    await expect(exportBackup({ ...data, dailyNew }, async (key) => files[key])).rejects.toThrow(
      /Invalid/,
    )
    const invalid = await fixtureArchive({ ...data, dailyNew }, files)
    await expect(parseBackup(invalid)).rejects.toThrow()
  }
})
