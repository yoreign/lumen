import { trial } from '../edition'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Download, FileArchive } from 'lucide-react'
import { useWorkspace } from '../context'
import { hasUnfinishedFlow } from '../flowSession'
import type { Library } from '../types'
import { fileSize } from './files'
import { inventory } from './inventory'
import { BackupTable } from './BackupTable'

export type Replacement = {
  name: string
  bytes: number
  moved?: number
  before: Library
  incoming: Library
  apply: () => void
}

export function RestorePreview({
  proposal,
  busy,
  status,
  recover,
  backup,
}: {
  proposal: Replacement
  busy: boolean
  status: string
  recover: boolean
  backup: (recovery?: boolean) => void
}) {
  const { store, show, data } = useWorkspace()
  const { name, bytes, before, incoming, apply } = proposal
  const heading = useRef<HTMLHeadingElement>(null)
  const local = useMemo(() => inventory(before), [before])
  const file = useMemo(() => inventory(incoming), [incoming])
  const [acknowledged, acknowledge] = useState(false)
  const lost = useMemo(() => {
    const saved = new Set(incoming.deletedEntries?.map((x) => x.id))
    return before.deletedEntries?.filter((x) => !saved.has(x.id)).length ?? 0
  }, [before, incoming])
  const outdated = data !== before || store.snapshot().status !== 'saved'
  const writing =
    hasUnfinishedFlow(before.flow) ||
    before.boards?.some((b) => b.draft || b.recall || b.first || b.last)
  useLayoutEffect(() => {
    heading.current?.closest('dialog')?.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="restore-preview stack">
      <h2 tabIndex={-1} ref={heading}>
        Restore backup?
      </h2>
      <p>
        {trial
          ? 'This replaces the temporary trial library. Reloading still clears your work.'
          : 'This replaces the entire library in this browser. Only the contents of the backup will remain.'}
      </p>
      <div className="restore-name row">
        <FileArchive size={18} aria-hidden="true" />
        <strong className="grow">
          <bdi>{name}</bdi>
        </strong>
        <span>{fileSize(bytes)}</span>
      </div>
      <BackupTable local={local} file={file} replacing />
      <div className="restore-advice">
        {!!proposal.moved && (
          <p>
            {proposal.moved} {proposal.moved === 1 ? 'older outline step' : 'older outline steps'} will
            move to <b>Sources and ideas</b> on the same Studio board, with the original reasons. Only
            main notes are numbered.
          </p>
        )}
        <p>Equal counts can hide changes. Export this library first to keep both copies.</p>
        {lost > 0 && (
          <label className="row danger-text">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => acknowledge(e.target.checked)}
            />
            I understand that {lost} deleted reference {lost === 1 ? 'entry is' : 'entries are'} missing
            from this backup and will be lost from Note history.
          </label>
        )}
        {writing && (
          <p className="danger-text">This also replaces your current Flow and Studio writing.</p>
        )}
        {incoming.comparison ? (
          <p>This restores the saved study comparison.</p>
        ) : (
          before.comparison && (
            <p>This backup has no study comparison, so your current comparison will be removed.</p>
          )
        )}
        {incoming.forecast ? (
          <p>This restores your one-day check data.</p>
        ) : (
          before.forecast && <p>Your current one-day check and its scores will be removed.</p>
        )}
        {!store.nativeBookFiles && bytes > 128 * 1024 ** 2 && (
          <p>
            This browser needs extra memory for large collections. Check that you have enough free
            storage.
          </p>
        )}
        <p className="muted">
          Save unfinished notes and flashcards first to keep citations and links. Their text stays in
          separate drafts in this tab.
        </p>
      </div>
      {outdated ? (
        <p role="alert" className="danger-text">
          {trial
            ? 'The trial changed. Cancel and finish your edits before choosing the file again.'
            : 'The library changed. Cancel and finish your edits. If another tab saved changes, reload this tab before choosing the file again.'}
        </p>
      ) : (
        <button className="btn restore-export" disabled={busy} onClick={() => backup()}>
          <Download size={16} /> Export current library
        </button>
      )}
      {status && <p role="status">{status}</p>}
      {recover && !outdated && (
        <button className="inline-action" disabled={busy} onClick={() => backup(true)}>
          Download recovery copy
        </button>
      )}
      <div className="modal-actions wrap">
        <button className="btn" onClick={() => show(null)}>
          Cancel
        </button>
        <button
          className="btn danger"
          disabled={busy || outdated || (lost > 0 && !acknowledged)}
          onClick={() => {
            show(null)
            apply()
          }}
        >
          Restore backup
        </button>
      </div>
    </div>
  )
}
