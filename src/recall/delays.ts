import type { ReviewLog } from './types'

const day = 86_400_000

export interface DelayedMiss {
  at: number
  gap: number
  count: number
}

/**
 * Only the last recorded grade before the 30 local dates matters for each
 * active history. Don't sort the archive, retain deleted-card objects, or
 * assume the most recent grade is the last one in an older backup.
 */
export function delayWindow(logs: readonly ReviewLog[], now: number) {
  const date = new Date(now)
  const end = new Date(now).setHours(24, 0, 0, 0)
  date.setDate(date.getDate() - 29)
  const start = date.setHours(0, 0, 0, 0)
  const entries: ReviewLog[] = []
  const anchors = new Map<string, number>()
  const ids = new Set<string>()
  let ordered = true
  let previous = -Infinity
  let before = -1
  for (let i = 0; i < logs.length; i++) {
    const log = logs[i]
    if (log.at < previous) ordered = false
    previous = log.at
    if (log.at < start) before = i
    else if (log.at < end) {
      entries.push(log)
      ids.add(log.cardId)
    }
  }
  // Normally the log is chronological. Walk back only far enough to find
  // the preceding grade for each card in this window.
  for (let i = before; i >= 0 && ids.size; i--) {
    const { at, cardId } = logs[i]
    if (at >= start || !ids.has(cardId)) continue
    if (at > (anchors.get(cardId) ?? -Infinity)) anchors.set(cardId, at)
    if (ordered && anchors.size === ids.size) break
  }
  // Stable sorting keeps recorded order for ties. Only the first tied grade
  // on the same card can have a positive gap.
  if (!ordered) entries.sort((a, b) => a.at - b.at)
  return { entries, anchors }
}

/** A stable clock dependency. Recount only when a grade becomes visible. */
export function gradesThrough(entries: readonly ReviewLog[], now: number) {
  if (entries.length && entries[entries.length - 1].at <= now) return entries.length
  let low = 0
  let high = entries.length
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (entries[mid].at <= now) low = mid + 1
    else high = mid
  }
  return low
}

export function recallByDelay({ entries, anchors }: ReturnType<typeof delayWindow>, count: number) {
  const last = new Map(anchors)
  const delayed = { attempts: 0, recalled: 0 }
  const sooner = { attempts: 0, recalled: 0 }
  const cards = new Set<string>()
  const misses = new Map<string, DelayedMiss>()
  for (let i = 0; i < count; i++) {
    const { cardId, at, grade, introduced } = entries[i]
    const previous = last.get(cardId)
    last.set(cardId, at)
    if (previous === undefined || introduced) continue
    const gap = at - previous
    const bucket = gap >= day ? delayed : sooner
    bucket.attempts++
    if (grade !== 1) bucket.recalled++
    if (gap < day) continue
    cards.add(cardId)
    if (grade === 1) {
      misses.set(cardId, { at, gap, count: (misses.get(cardId)?.count ?? 0) + 1 })
    }
  }
  return { delayed, sooner, distinct: cards.size, misses }
}

export type RecallByDelay = ReturnType<typeof recallByDelay>
