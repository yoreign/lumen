import { useMemo } from 'react'
import { useWorkspace } from '../context'
import { dailyPlan } from '../recall/daily'
import { canPractice } from '../recall/scheduler'
import { cardsForNotes, mapCards } from './model'
import type { MapBoard } from './workspace'

export function useStudy(scope: string[] | MapBoard) {
  const { data, review, toast, now } = useWorkspace()
  const cards = useMemo(
    () => (Array.isArray(scope) ? cardsForNotes(data, scope) : mapCards(data, scope)),
    [data.notes, data.cards, scope],
  )
  const { due, available } = useMemo(() => {
    const at = Math.max(now, Date.now())
    const due = dailyPlan(cards, data.logs, data.dailyNew, at).cards.length
    return { due, available: cards.reduce((sum, c) => sum + Number(canPractice(c, at)), 0) }
  }, [cards, data.logs, data.dailyNew, now])
  function study(practice = false) {
    if (!cards.length) return toast('Create a flashcard from a note or its cited passage first.')
    if (practice ? !available : !due)
      return toast(
        practice
          ? 'No active flashcards here.'
          : 'Nothing due here. Try untimed practice with Shift + R.',
      )
    review({ ids: cards.map((c) => c.id), practice })
  }
  return { cards, due, available, study }
}
