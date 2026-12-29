import type { Library, Board } from '../types'
import type { Store } from '../store'
import { hold, transientOnly } from '../drafts'
import { uid } from '../utils'

// Keep only interrupted text, never the study source, grading, links, masks
// or a whole stale library. The recovery copy lives in the interrupted tab.
const name = 'lumen-interrupted-writing-v1'
const flowFields = ['draft', 'first', 'rationale', 'title', 'laterQuestion'] as const
const boardFields = ['draft', 'recall'] as const
type Field = (typeof flowFields)[number] | (typeof boardFields)[number]
type Part = { field: Field; before?: string; text: string }
type Subject = { mode: 'Flow' | 'Studio'; key: string; parts: Part[] }
type Session = NonNullable<Library['flow']>
export type Recovered = Subject & { draftId: string }

export const fieldLabel: Record<Field, string> = {
  draft: 'Your writing',
  first: 'First answer',
  rationale: 'Connection',
  title: 'Title',
  laterQuestion: 'Question for later',
  recall: 'Answer from memory',
}
export function describeChanges(subject: Subject) {
  return subject.parts.map(({ field, text }) => fieldLabel[field] + '\n' + text).join('\n\n')
}

function flowKey(s: Session) {
  const p = s.passage
  return JSON.stringify([
    s.started,
    s.step,
    s.noteId,
    p?.bookId,
    p?.page,
    p?.start,
    p?.end,
    s.prompt,
    s.link,
  ])
}
function boardKey(b: Board) {
  return JSON.stringify([b.id, b.created, b.hidden === true])
}

export function changedWriting(saved: Library, live: Library) {
  const changed: Subject[] = []
  function remember(
    mode: Subject['mode'],
    key: string,
    fields: readonly Field[],
    now: Partial<Record<Field, string>>,
    previous?: Partial<Record<Field, string>>,
  ) {
    const parts: Part[] = []
    for (const field of fields) {
      const text = now[field],
        before = previous?.[field]
      if (text?.trim() && text !== before) parts.push({ field, before, text })
    }
    if (parts.length) changed.push({ mode, key, parts })
  }
  const s = live.flow
  if (s && s !== saved.flow && s.step >= 1) {
    remember(
      'Flow',
      flowKey(s),
      flowFields,
      s,
      saved.flow?.started === s.started ? saved.flow : undefined,
    )
  }
  if (live.boards !== saved.boards) {
    const previous = new Map(saved.boards?.map((b) => [b.id, b]))
    for (const board of live.boards ?? []) {
      const old = previous.get(board.id)
      if (board !== old)
        remember('Studio', boardKey(board), board.hidden ? ['recall'] : ['draft'], board, old)
    }
  }
  return changed
}

function valid(subject: Subject) {
  const keys: readonly string[] =
    subject?.mode === 'Flow' ? flowFields : subject?.mode === 'Studio' ? boardFields : []
  return (
    typeof subject?.key === 'string' &&
    Array.isArray(subject.parts) &&
    subject.parts.length > 0 &&
    subject.parts.length <= keys.length &&
    subject.parts.every(
      (part) =>
        keys.includes(part?.field) &&
        (part.before === undefined || typeof part.before === 'string') &&
        typeof part.text === 'string' &&
        part.text.trim() &&
        (part.field !== 'laterQuestion' || part.text.length <= 4000),
    )
  )
}

function current(data: Library, item: Subject) {
  if (item.mode === 'Flow') return data.flow && flowKey(data.flow) === item.key ? data.flow : undefined
  return data.boards?.find((board) => boardKey(board) === item.key)
}

function value(subject: Board | Session, field: Field) {
  return (subject as Partial<Record<Field, string>>)[field]
}

// A direct resume may only restore text to its original task. If another
// tab has changed even one of the same fields the detached copy stays in New.
export function resumeWriting(data: Library, item: Subject, now = Date.now()) {
  const target = current(data, item)
  if (!target || !valid(item)) return
  const patch: Partial<Record<Field, string>> = {}
  for (const part of item.parts) {
    const saved = value(target, part.field)
    if (saved === part.text) continue
    if (saved !== part.before) return
    patch[part.field] = part.text
  }
  if (!Object.keys(patch).length) return
  if ('started' in target) {
    if (target.step === 4) return
    return { data: { ...data, flow: { ...target, ...patch } }, page: 'flow' as const, id: target.noteId }
  }
  return {
    data: {
      ...data,
      boards: data.boards!.map((b) => (b === target ? { ...b, ...patch, updated: now } : b)),
    },
    page: 'studio' as const,
    id: target.id,
  }
}

export function watchInterruptions(store: Store) {
  function save(event: PageTransitionEvent) {
    if (event.persisted) return
    const snapshot = store.snapshot()
    if (snapshot.status === 'saved' || snapshot.status === 'restoring') return
    try {
      const changed = changedWriting(store.committed(), snapshot.data)
      if (changed.length) sessionStorage.setItem(name, JSON.stringify(changed))
    } catch {
      // Private browsing or a full tab store can prevent recovery. The usual
      // pending-save notice, leave guard and recovery export remain active.
    }
  }
  window.addEventListener('pagehide', save)
  return () => window.removeEventListener('pagehide', save)
}

export function takeInterrupted(data: Library): Recovered[] {
  const result: Recovered[] = []
  try {
    const text = sessionStorage.getItem(name)
    if (!text) return result
    const rows = JSON.parse(text)
    if (!Array.isArray(rows)) return result
    const unsaved = rows.filter(valid).filter((item: Subject) => {
      const target = current(data, item)
      return !target || item.parts.some((part) => value(target, part.field) !== part.text)
    })
    // Release the short-lived transport before writing the regular drafts.
    sessionStorage.removeItem(name)
    for (const item of unsaved) {
      const draftId = 'interrupted-' + uid()
      const title = 'Recovered ' + item.mode + ' writing'
      hold({ kind: 'note', key: draftId, draft: { title, body: describeChanges(item) } })
      result.push({ ...item, draftId })
    }
    if (result.length && transientOnly()) sessionStorage.setItem(name, text)
  } catch {
    // A damaged or unavailable tab store must not stop the library opening.
  }
  return result
}
