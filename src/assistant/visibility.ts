import { useMemo } from 'react'
import { useWorkspace } from '../context'
import { indexNotes } from '../links'
import { pendingAnswer } from '../recentNotes'
import type { Library, Note, Source } from '../types'

// Do not reveal an outstanding answer indirectly via a suggestion, a second
// note about the same passage or an outline. This filter is local only.
export function visibility(data?: Library) {
  const hidden = new Set<string>()
  const answers = new Set<string>()
  const byId = data ? indexNotes(data.notes).byId : undefined
  const normalize = (s: string) => s.toLowerCase().replace(/\s+/gu, ' ').trim()
  function hide(text?: string) {
    if (text?.trim()) answers.add(normalize(text))
  }
  function hideSource(source?: Source) {
    if (source?.entryId) hidden.add(source.entryId)
    hide(source?.quote)
  }
  function hideNote(id?: string) {
    if (!id) return
    hidden.add(id)
    const n = byId?.get(id)
    hide(n?.title)
    hide(n?.body)
    if (n?.role === 'reference') hideSource(n.source)
  }
  const pending = data && pendingAnswer(data)
  if (pending) {
    hideNote(pending)
    hide(data.forecast?.active?.reference)
  }
  if (data?.flow?.step === 1) {
    hideNote(data.flow.noteId)
    hideSource(data.flow.passage)
  }
  for (const board of data?.boards ?? []) {
    if (!board.hidden) continue
    for (const item of board.items) {
      hideNote(item.noteId)
      hideSource(item.source)
    }
    for (const step of board.structure?.steps ?? []) hideNote(step.noteId)
  }
  function text(value?: string) {
    if (!value || !answers.size) return true
    const content = normalize(value)
    if (answers.has(content)) return false
    for (const answer of answers) {
      if (answer.length > 16 && content.includes(answer)) return false
    }
    return true
  }
  function note(n: Partial<Note>) {
    return (!n.id || !hidden.has(n.id)) && text(n.title) && text(n.body)
  }
  function source(s?: Source) {
    if (s?.entryId) {
      const entry = byId?.get(s.entryId)
      if (
        hidden.has(s.entryId) ||
        entry?.role !== 'reference' ||
        entry.source?.bookId !== s.bookId ||
        entry.source.page !== s.page
      )
        return false
    }
    return text(s?.quote)
  }
  return { note, text, source }
}
export function useVisibility() {
  const data = useWorkspace()?.data
  return useMemo(() => visibility(data), [data?.boards, data?.forecast, data?.flow, data?.notes])
}
