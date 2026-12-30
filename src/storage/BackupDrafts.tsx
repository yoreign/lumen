import { useSyncExternalStore } from 'react'
import { draftCount, watchDraftCount } from '../drafts'
import './storage.css'

// Match the New menu without exposing text from a draft or a hidden board.
export function BackupDrafts() {
  const count = useSyncExternalStore(watchDraftCount, draftCount)
  if (!count) return null
  return (
    <div className="backup-drafts" role="note" aria-label="Unfinished drafts">
      <strong>
        Backups exclude {count} unfinished {count === 1 ? 'draft' : 'drafts'} in this tab.
      </strong>
      <p>
        Open <b>New</b> to finish notes, flashcards, margin comments, book recall or paired Flow. Save
        your work and export again before closing this tab.
      </p>
      <p>Backups include saved writing from individual Flow and Studio.</p>
    </div>
  )
}
