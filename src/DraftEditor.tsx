import { useState, useCallback, useEffect } from 'react'
import { useWorkspace, replace, type Overlay } from './context'
import {
  hold,
  drafts,
  discard,
  isDraftHeld,
  transientOnly,
  reopenDraft,
  finishDraft,
  draftFigure,
} from './drafts'
import { ensureEntry, entryForSource, sourcesOf, replaceCitation } from './zettel/references'
import { roleNames, roleOf } from './zettel/roles'
import { uid } from './utils'
import { currentOrigin } from './library/bookRecall'
import type { Library } from './types'
import type { Placement } from './maps/model'
import { decodeFigure } from './figures'
import CardForm from './recall/CardForm'
import { Fleeting } from './zettel/Fleeting'
import NoteForm from './NoteForm'
import Modal from './Modal'

type Draft = Extract<Overlay, { kind: 'note' | 'card' }>

function openEditor(overlay: Draft, data: Library) {
  let o = reopenDraft(overlay, data)
  // A deleted reference cannot be reintroduced by resuming an old editor.
  if (o.kind === 'note') {
    const list = sourcesOf(o.draft)
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].entryId && !entryForSource(data, list[i]))
        o = { ...o, draft: replaceCitation(o.draft, i) }
    }
  } else if (o.draft.source?.entryId && !entryForSource(data, o.draft.source)) {
    o = { ...o, draft: { ...o.draft, source: undefined, selection: undefined } }
  }
  if (o.kind !== 'note' || !o.resume) return { o }
  const held = drafts().find((d) => d.key === o.resume)
  if (held?.kind !== 'note' || !held.origin) return { o }
  const { origin } = held
  if (currentOrigin(data, origin)) return { o, origin }
  // After an intervening restore, the same ID may describe a different
  // source. Retain the learner's text without attaching a stale reference.
  const links = o.draft.links?.filter((id) => id !== origin.noteId)
  return {
    o: { ...o, draft: { ...o.draft, source: undefined, sources: undefined, links } },
    detached: true,
  }
}

export default function DraftEditor({ overlay }: { overlay: Draft }) {
  const { data, show, write, toast, store, page, go } = useWorkspace()
  const [{ o, origin, detached }] = useState(() => openEditor(overlay, data))
  const close = () => show(null)
  const [key] = useState(() => o.resume || o.kind + '-' + (o.draft.id ?? uid()))
  const needsImage = !!(o.kind === 'card' && o.resume && o.draft.figure && !o.draft.imageData)
  const [recovery, setRecovery] = useState<{ imageData?: string }>()
  useEffect(() => {
    if (needsImage) void draftFigure(key).then((imageData) => setRecovery({ imageData }))
  }, [key, needsImage])
  // Keep the same immutable Blob for the image on screen and a possible
  // draft. A resumed draft must never fetch a reused ID from another library.
  const [loadImage] = useState(() => {
    let opened: Promise<Blob> | undefined
    return (id: string) => {
      if (needsImage) return Promise.reject(Error('Original image unavailable'))
      return (opened ??= store.getBlob(id))
    }
  })
  const finish = (savedId?: string, undo?: () => void) => {
    if (savedId) {
      const kind = o.kind
      const offer = !o.draft.id && page !== 'review'
      finishDraft(store, key, () => {
        const live = store.committed()
        const saved =
          kind === 'note'
            ? live.notes.find((n) => n.id === savedId)
            : live.cards.find((c) => c.id === savedId)
        const followUp =
          o.kind === 'note'
            ? o.extraction?.parent.id
            : saved && 'front' in saved
              ? (saved.source?.entryId ?? saved.noteId)
              : undefined
        const label = undo
          ? 'Two main notes saved'
          : o.kind === 'note'
            ? roleNames[roleOf(saved && 'body' in saved ? saved : o.draft)] + ' saved'
            : 'Flashcard saved'
        toast(label, offer || undo ? { kind, id: savedId, undo, followUp } : undefined)
      })
    } else {
      discard(key)
      if (overlay.kind === 'note') overlay.onCancel?.()
    }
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
    (draft: Partial<import('./types').Note>, placement?: Placement) => {
      if (overlay.kind === 'note' && overlay.quick && !draft.body?.trim()) return discard(key)
      const original = draft.id ? data.notes.find((n) => n.id === draft.id) : undefined
      const intent =
        o.kind === 'note' && (!o.continueFrom || placement)
          ? { mapId: o.mapId, continueFrom: o.continueFrom, placement }
          : {}
      hold({ key, kind: 'note', draft, ...intent, baseLinks: original?.links, origin }, original)
    },
    [key],
  )
  const holdCard = useCallback(
    (draft: import('./recall/types').CardDraft) =>
      hold(
        { key, kind: 'card', draft },
        draft.id ? data.cards.find((c) => c.id === draft.id) : undefined,
        loadImage,
      ),
    [key, loadImage],
  )
  if (o.kind === 'note' && o.continueFrom && data.boards?.some((b) => b.id === o.mapId && b.hidden)) {
    return (
      <Modal kind="note" dismiss={close}>
        <h2>Sources hidden</h2>
        <p>Show sources in Studio before continuing this thought. Your draft stays in this tab.</p>
        <div className="modal-actions">
          <button className="btn" onClick={close}>
            Close
          </button>
          <button className="btn primary" onClick={() => go('studio', o.mapId)}>
            Resume in Studio
          </button>
        </div>
      </Modal>
    )
  }
  return (
    <Modal kind={o.kind} dismiss={dismiss}>
      {detached && (
        <p role="alert" className="resume-message">
          Your book reference changed or is unavailable. Check your text before saving without its
          citation and automatic link.
        </p>
      )}
      {o.resume && o.draft.id && (
        <p className="resume-message">Resumed your unfinished edit. Cancel discards it.</p>
      )}
      {o.kind === 'note' && overlay.kind === 'note' && overlay.quick && !o.draft.id ? (
        <Fleeting draft={o.draft} onDraft={holdNote} onFinish={finish} />
      ) : o.kind === 'note' ? (
        <NoteForm
          draft={o.draft}
          extraction={o.extraction}
          mapId={o.mapId}
          continueFrom={o.continueFrom}
          placement={o.placement}
          onDraft={holdNote}
          onFinish={finish}
          onCite={
            !o.resume && !o.extraction && !o.draft.id && o.draft.source?.quote
              ? () => {
                  if (!o.draft.source) return
                  discard(key)
                  show({ kind: 'cite', source: o.draft.source })
                }
              : undefined
          }
        />
      ) : needsImage && !recovery ? (
        <p role="status">Recovering the flashcard image…</p>
      ) : (
        <CardForm
          compareLinked={o.compareLinked}
          draft={recovery ? { ...o.draft, ...recovery } : o.draft}
          missingImage={needsImage && !recovery?.imageData}
          {...data}
          onDraft={holdCard}
          getBlob={loadImage}
          onSave={(c, imageData) => {
            const files = c.figure && imageData ? { [c.figure.id]: decodeFigure(imageData) } : undefined
            write((d) => {
              const bound = c.source && ensureEntry(d, c.source)
              const saved = bound ? { ...c, source: bound.source } : c
              return { ...(bound?.data ?? d), cards: replace(d.cards, saved) }
            }, files)
            finish(c.id)
          }}
          onClose={() => finish()}
        />
      )}
    </Modal>
  )
}
