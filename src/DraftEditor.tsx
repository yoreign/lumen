import { useState, useCallback } from 'react'
import { useWorkspace, replace, type Overlay } from './context'
import { hold, discard, isDraftHeld, transientOnly, reopenDraft, finishDraft } from './drafts'
import { uid } from './utils'
import { decodeFigure } from './figures'
import CardForm from './recall/CardForm'
import NoteForm from './NoteForm'
import Modal from './Modal'

type Draft = Extract<Overlay, { kind: 'note' | 'card' }>

export default function DraftEditor({ overlay }: { overlay: Draft }) {
  const { data, show, write, toast, store, page } = useWorkspace()
  const [o] = useState(() => reopenDraft(overlay, data))
  const close = () => show(null)
  const [key] = useState(() => o.resume || o.kind + '-' + (o.draft.id ?? uid()))
  const finish = (savedId?: string) => {
    if (savedId) {
      const kind = o.kind
      const offer = !o.draft.id && page !== 'review'
      finishDraft(store, key, () =>
        toast(kind === 'note' ? 'Note saved' : 'Card saved', offer ? { kind, id: savedId } : undefined),
      )
    } else discard(key)
    close()
  }
  const dismiss = () => {
    if (isDraftHeld(key))
      toast(
        transientOnly()
          ? 'Draft kept until reload. Reopen from New.'
          : 'Draft kept in this tab. Reopen from New.',
      )
    close()
  }
  const holdNote = useCallback(
    (draft: Partial<import('./types').Note>) => {
      const original = draft.id ? data.notes.find((n) => n.id === draft.id) : undefined
      hold({ key, kind: 'note', draft, baseLinks: original?.links }, original)
    },
    [key],
  )
  const holdCard = useCallback(
    (draft: import('./recall/types').CardDraft) =>
      hold(
        { key, kind: 'card', draft },
        draft.id ? data.cards.find((c) => c.id === draft.id) : undefined,
      ),
    [key],
  )
  return (
    <Modal kind={o.kind} dismiss={dismiss}>
      {o.resume && o.draft.id && (
        <p className="resume-message">Resumed your unfinished edit. Cancel discards it.</p>
      )}
      {o.kind === 'note' ? (
        <NoteForm draft={o.draft} extraction={o.extraction} onDraft={holdNote} onFinish={finish} />
      ) : (
        <CardForm
          draft={o.draft}
          {...data}
          onDraft={holdCard}
          getBlob={store.getBlob}
          onSave={(c, imageData) => {
            const files = c.figure && imageData ? { [c.figure.id]: decodeFigure(imageData) } : undefined
            write((d) => ({ ...d, cards: replace(d.cards, c) }), files)
            finish(c.id)
          }}
          onClose={() => finish()}
        />
      )}
    </Modal>
  )
}
