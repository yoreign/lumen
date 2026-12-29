# Collection write review

Lumen now waits for IndexedDB to commit imports and example library changes, including files, before showing success. A second tab cannot replace a newer revision by confirming an older change.

## What exposed the problem

On the earlier production build, the empty Desk could appear before removal of the examples finished. An immediate refresh sometimes brought the sample cards back. In separate Chromium checks, a Markdown import opened its new article and showed “1 note imported” while another database reader still prevented any writes. Chromium showed its leave-page warning. Accepting the reload discarded the import. A simulated quota failure on card import produced both “2 cards imported” and “Couldn’t save”. Retry persisted the cards.

## Regression checks

All nine cases in `tests/integration/collection-commit.pw.ts` passed across focused runs on isolated production builds with a single Chromium worker. The original immediate refresh case in `storage.pw.ts` also passed. The checks use disposable browser storage, original fixtures and exported backups. A real read-only transaction holds the revision store until the test releases it. A one-time quota exception exercises rollback without filling the disk.

| Operation                      | Expected behavior                                                                                                                                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Remove and add examples        | The Desk waits, including after Escape. Reload at its first appearance preserves a personal note and both PDF and EPUB bytes.                                                                            |
| Confirm removal in a stale tab | A newer note saved in a second tab wins. The first tab reports the changed library and sees all records after reload.                                                                                    |
| Add two books                  | The confirmation waits for the write. Immediate reload preserves both files. Failure on the second file leaves the old records intact and no orphan file.                                                |
| Import Markdown or a text deck | A failed write shows a storage explanation and leaves the old library intact. Importing the same file again waits for completion before success. An immediate reload preserves new and existing records. |

## Ordinary edits

Before the draft fix, reopening an existing note during a blocked save treated that tab’s own pending edit as a change from elsewhere. Saving again left a duplicate under New. Pressing Escape left two drafts.

Both regressions exercise a 360-pixel-wide viewport. A blocked save displays “Saving… Keep this tab open.” The note remains editable. Saving twice preserves the second edit after reload with no stale draft. Pressing Escape on the second edit leaves the first on disk and one resumable draft attached to its note. The check resumes that draft, saves it and reloads again.

A separate case simulates a quota failure on the first edit. Before the cancellation fix, typing a second edit and choosing Cancel could erase the first recovery copy. The check accepts a reload before Retry, reopens the original note and saves the recovered text.

Keep ordinary edits responsive. The existing revision check, serial write queue, retry and tab-local drafts cover the main risks. Reserve explicit saved messages for completed writes. A browser warning cannot guarantee recovery if the operating system closes a tab. The checks cover browser-visible transaction boundaries. They do not simulate a power failure, device loss or deletion of browser storage.
