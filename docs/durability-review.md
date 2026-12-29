# Local library durability

## Keeping a primary library

Use one regular browser profile and the same address, including protocol, host and port. A private preview and a portable edition each have their own storage. Even changing between `localhost` and `127.0.0.1` starts a separate library. Replacing the app folder at the same address keeps the browser's library separate from those files.

1. Finish open note and card drafts. They live in the current tab and a backup excludes them. Let saves complete.
2. In Settings, choose **Export backup**. Keep several dated copies somewhere private outside browser storage. Backups include books, saved work, recent note history including deleted text, and the optional study comparison. Anyone with the file can read it.
3. Before moving, verify a copy in a separate browser profile or at the destination. Back up the destination first. **Restore backup** replaces that site's library in the current profile. Check a personal note, a source page, a diagram and your review history before giving up the original.
4. Enable offline access again at a new address. For updates, keep the app connected until Settings reports an update ready, then close all its tabs and reopen. The offline cache contains the app. Browser eviction or clearing site data can still remove the library.

## What to do after a warning

- If Settings asks for a reload, another save interrupted a consistent export. Reload the saved tab and export again.
- If a tab reports unsaved work, **keep it open**. Export its copy before reloading and back up the saved tab separately. Try **Retry** after resolving a storage failure. A conflict needs a manual comparison. Restore one copy in a separate profile to recover the pieces you want.
- An unsaved copy may include files already replaced in another tab. Check those sources and diagrams. If a file is unavailable, **Download recovery copy** keeps readable files and the remaining study records.
- If the browser closes an older tab’s database connection during an upgrade, **Download recovery copy** produces `Lumen-tab-recovery.lumen`. It keeps the tab’s records and pending files. Books and diagrams stored only on disk stay out of this file. A raw JSON fallback requires manual recovery.

## What the audit established

Four reproducible problems led to changes.

| Previous failure                                                                                  | Regression check                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An open Settings tab could leave out a newly saved note or pair old book metadata with new bytes. | A saved tab checks its snapshot and the database revision before and after collecting files. A stale export is blocked until refreshed.                                     |
| An image draft resumed after a restore could create a backup that failed to load.                 | A synthetic diagram passes through a draft, a library replacement, a resumed save and a second restore. Export and restore share validation.                                |
| Retrying an interrupted note save left a duplicate draft in New.                                  | One browser write is deliberately aborted. A second tab sees the prior library. The recovery copy includes the pending text. Retry saves it and removes the matching draft. |
| A disconnected tab could only download raw JSON after an upgrade.                                 | The full export stops. Explicit recovery returns a restorable archive of the tab's study data and includes pending file bytes.                                              |

The focused checks live in [durability.test.ts](../tests/durability.test.ts) and [durability.pw.ts](../tests/integration/durability.pw.ts). Related tests cover [database migration and conflicts](../tests/integration/storage.pw.ts), [offline maintenance](../tests/integration/offline-controls.pw.ts) and [damaged updates](../tests/integration/offline-upgrade.pw.ts).

A separate bounded test in simulated IndexedDB used 2,000 linked notes, 2,012 cards and 8,000 scheduler-generated review logs. The 150 EPUB records reused the three small starter files. After saving, reopening, exporting, clearing, restoring and reopening again, all records and file bytes matched. This checks record counts and transaction boundaries. It does not measure the memory needed for a shelf of large PDFs.

A two-build check used disposable Chromium storage and an isolated portable server. Both versions stayed cached until the last old tab closed. The updated version reopened after a browser restart with the server stopped. Its backup matched the earlier library and original book bytes. A grade recorded offline survived another reload.

These checks used synthetic study content. The origin transfer used two local addresses in the same browser profile. It did not access a live private preview. The transaction aborts exercise browser-level failures. They cannot establish how a particular device handles power loss, eviction or a full disk.

## Restoring a library

The first integrated Chromium run exposed a race. The restored card count appeared while the replacement file transaction was still pending. Reloading at that point could show the previous library again. The application now keeps the prior snapshot until the replacement transaction commits. Keep this tab open while **Restoring your library** is displayed. A failed write leaves the existing collection and its drafts available. If a different tab commits during confirmation, check those changes before retrying.

The reviewer held a real IndexedDB read transaction open to delay the replacement, then verified both the records and original book bytes after an immediate reload. A separate test raised a quota error during the final book write and verified that the unfinished edit was still attached to the original note. Both checks exposed the original behavior and passed in Chromium with the change, as did the original immediate-reload case. See [the browser tests](../tests/integration/restore-commit.pw.ts) and [the storage checks](../tests/durability.test.ts).
