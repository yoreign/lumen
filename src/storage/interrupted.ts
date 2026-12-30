import type { Library, Board } from '../types'
import type { Store } from '../store'
import { discard, drafts, finishDraft, hold, isDraftHeld, transientOnly } from '../drafts'
import { uid } from '../utils'

// Keep only interrupted text, never the study source, grading, links, masks
// or a whole stale library. The recovery copy lives in the interrupted tab.
const name = 'lumen-interrupted-writing-v1'
const flowFields = ['draft', 'first', 'rationale', 'title', 'laterQuestion'] as const
const boardFields = ['draft', 'first', 'last'] as const
const trialFields = ['recall'] as const
type Field = (typeof flowFields)[number] | (typeof boardFields)[number] | 'recall'
type Part = { field: Field; before?: string; text: string }
type Subject = {
  mode: 'Flow' | 'Studio'
  key: string
  parts: Part[]
  boardTitle?: string
  concealed?: boolean
}
type Session = NonNullable<Library['flow']>
export type Recovered = Subject & { draftId: string }

const fieldLabel: Record<Field, string> = {
  draft: 'Your writing',
  first: 'First answer',
  rationale: 'Connection',
  title: 'Title',
  laterQuestion: 'Question for later',
  recall: 'Answer from memory',
  last: 'Latest answer from memory',
}

export function displayWriting(subject: Subject) {
  // A first blind trial can populate the synthesis, first and last attempt
  // together. Restore all three fields but show the learner the text once.
  return subject.parts
    .filter(({ field, text }, index, all) =>
      field !== 'first' && field !== 'last' ? true : !all.slice(0, index).some((p) => p.text === text),
    )
    .map(({ field, text }) => ({
      label: fieldLabel[field],
      text: field === 'laterQuestion' && !text.trim() ? 'Question cleared' : text,
    }))
}
export function describeChanges(subject: Subject) {
  return displayWriting(subject)
    .map(({ label, text }) => label + '\n' + text)
    .join('\n\n')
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
  return JSON.stringify([b.id, b.created, b.hidden === true, b.title])
}

export function changedWriting(saved: Library, live: Library) {
  const changed: Subject[] = []
  function remember(
    subject: Omit<Subject, 'parts'>,
    fields: readonly Field[],
    now: Partial<Record<Field, string>>,
    previous?: Partial<Record<Field, string>>,
  ) {
    const parts: Part[] = []
    for (const field of fields) {
      const text = now[field],
        before = previous?.[field]
      // An absent question means "suggest one". Clearing the suggestion is
      // a real edit, even if there was no explicit question in the old draft.
      if (text !== undefined && text !== before && (text.trim() || field === 'laterQuestion'))
        parts.push({ field, before, text })
    }
    if (parts.length) changed.push({ ...subject, parts })
  }
  const s = live.flow
  if (s && s !== saved.flow) {
    remember(
      { mode: 'Flow', key: flowKey(s) },
      flowFields,
      s,
      saved.flow?.started === s.started ? saved.flow : undefined,
    )
  }
  if (live.boards !== saved.boards) {
    const previous = new Map(saved.boards?.map((b) => [b.id, b]))
    for (const board of live.boards ?? []) {
      const old = previous.get(board.id)
      if (board === old) continue
      const target = { mode: 'Studio' as const, key: boardKey(board), boardTitle: board.title }
      // Hide and Reveal can both run while the previous write is pending.
      // Never put a concealed synthesis in the blind answer's preview.
      if (board.hidden) remember(target, trialFields, board, old)
      remember({ ...target, concealed: board.hidden }, boardFields, board, old)
    }
  }
  return changed
}

function valid(subject: Subject) {
  const keys: readonly string[] =
    subject?.mode === 'Flow'
      ? flowFields
      : subject?.mode === 'Studio'
        ? [...boardFields, ...trialFields]
        : []
  return (
    typeof subject?.key === 'string' &&
    (subject.boardTitle === undefined || typeof subject.boardTitle === 'string') &&
    Array.isArray(subject.parts) &&
    subject.parts.length > 0 &&
    subject.parts.length <= keys.length &&
    subject.parts.every(
      (part) =>
        keys.includes(part?.field) &&
        (part.before === undefined || typeof part.before === 'string') &&
        typeof part.text === 'string' &&
        (part.field === 'laterQuestion' ? part.text.length <= 4000 : part.text.trim()),
    )
  )
}

function current(data: Library, item: Subject) {
  if (item.mode === 'Flow') return data.flow && flowKey(data.flow) === item.key ? data.flow : undefined
  return data.boards?.find((board) => board.title === item.boardTitle && boardKey(board) === item.key)
}

function value(subject: Board | Session, field: Field) {
  return (subject as Partial<Record<Field, string>>)[field]
}

// A direct resume may only restore text to its original task. If another
// tab has changed even one of the same fields the detached copy stays in New.
export function resumeWriting(data: Library, item: Subject, now = Date.now()) {
  const target = current(data, item)
  if (!target || !valid(item) || item.concealed) return
  if ('items' in target && item.parts.some((p) => (p.field === 'recall') !== !!target.hidden)) return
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

// Only the specific draft being submitted may survive another interrupted
// resume under its previous key. A dismissed copy, even an identical one,
// belongs to the learner and must remain independent.
const submitting = new WeakMap<Store, Recovered>()
export function submitWriting(store: Store, item: Recovered, saved: () => void) {
  const snapshot = store.snapshot()
  const result = snapshot.status === 'saved' && resumeWriting(snapshot.data, item)
  if (!result) return
  submitting.set(store, item)
  store.write(() => result.data)
  finishDraft(store, item.draftId, () => {
    submitting.delete(store)
    saved()
  })
  return result
}

export function watchInterruptions(store: Store) {
  function save(event: PageTransitionEvent) {
    if (event.persisted) return
    const snapshot = store.snapshot()
    if (snapshot.status === 'saved' || snapshot.status === 'restoring') return
    try {
      const changed = changedWriting(store.committed(), snapshot.data)
      const pending = submitting.get(store)
      const target = pending && current(snapshot.data, pending)
      if (
        pending &&
        target &&
        !isDraftHeld(pending.draftId) &&
        pending.parts.every((p) => value(target, p.field) === p.text)
      ) {
        const index = changed.findIndex(
          (row) =>
            row.mode === pending.mode &&
            row.key === pending.key &&
            row.parts.every((p) => pending.parts.some((old) => p.field === old.field)),
        )
        if (index !== -1) changed[index] = pending
      }
      if (changed.length) sessionStorage.setItem(name, JSON.stringify(changed))
    } catch {
      // Private browsing or a full tab store can prevent recovery. The usual
      // pending-save notice, leave guard and recovery export remain active.
    }
  }
  window.addEventListener('pagehide', save)
  return () => window.removeEventListener('pagehide', save)
}

export function clearInterrupted() {
  try {
    sessionStorage.removeItem(name)
    sessionStorage.removeItem('lumen-comparison-sample-1')
  } catch {
    // Some browsers disable per-tab storage.
  }
}

export function takeInterrupted(data: Library): Recovered[] {
  const result: Recovered[] = []
  try {
    const text = sessionStorage.getItem(name)
    if (!text) return result
    const rows = JSON.parse(text)
    if (!Array.isArray(rows)) return result
    // Release the short-lived transport before writing the regular drafts.
    sessionStorage.removeItem(name)
    for (const item of rows.filter(valid) as (Subject & { draftId?: string })[]) {
      const title =
        'Recovered ' + item.mode + ' writing' + (item.boardTitle ? ' · ' + item.boardTitle : '')
      const body = describeChanges(item)
      const copy = (key: string) => ({ kind: 'note' as const, key, draft: { title, body } })
      // A conflict can release the draft to its editor before reloading.
      // Even an edit to only a tag or question makes it a separate copy.
      const existing =
        typeof item.draftId === 'string' &&
        item.draftId.startsWith('interrupted-') &&
        drafts().find((d) => d.key === item.draftId && JSON.stringify(d) === JSON.stringify(copy(d.key)))
      const target = current(data, item)
      if (target && item.parts.every((part) => value(target, part.field) === part.text)) {
        if (existing) discard(existing.key)
        continue
      }
      const draftId = existing ? existing.key : 'interrupted-' + uid()
      if (!existing) hold(copy(draftId))
      result.push({ ...item, draftId })
    }
    if (result.length && transientOnly()) sessionStorage.setItem(name, text)
  } catch {
    // A damaged or unavailable tab store must not stop the library opening.
  }
  return result
}
