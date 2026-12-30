# Six months with one Lumen library

Snapshot `f82ac86`, compared with release `33f62a9`. I exercised the committed TypeScript modules in memory with synthetic records and a generated PDF. The launcher, service worker and UI findings come from source inspection. No browser or existing library was used.

## 1. High · An older copy can silently discard newer fields

`src/backup.ts:245–268,285–306,329` accepts the same format numbers in both releases. In applicable formats 2–4, the older importer and exporter dropped shelves, book pin, completion and opening time, live and historical recall questions, and Studio publication state. The newer code preserved them.

Two portable folders using the same browser profile and address share storage (`docs/portable.md:21`). An active worker can serve the earlier app while an update waits (`scripts/offline-worker.js:104–115`). **Check offline files** verifies that active copy (`src/Offline.tsx:48–72,214–231`).

Version backups containing newer fields and guard the database against older writers (`src/store.ts:16–30`). Test both launch orders, including a retained worker. The older build must reject unsupported data before replacement. The newer build should read old backups and preserve every added field on re-export.

## 2. High · A restored library can erase unfinished diagram edits

Edit a saved card’s masks or cue, press Escape, then restore even the same backup. The confirmation promises separate drafts (`src/Dialogs.tsx:167`). Existing images have no inline bytes (`src/recall/CardForm.tsx:23–30,60–64,134`). Calling `detachDrafts()` on this case retained only front, back and deck (`src/drafts.ts:131–143`, `src/main.tsx:302–305`).

Detect affected drafts before replacement and offer to return and finish them. If carrying them across, capture the original bytes first and assign fresh image IDs. Test edited existing masks, a different library reusing the ID, and failed restore preserving the attached edit.

## 3. High · Cumulative imports can outgrow both backup paths

`src/markdown.ts:188–198` accepts a 1 MiB ASCII body intact. Six allowed batches of 23 unique such files would total 138 MiB before JSON overhead. Both exports enforce a 128 MiB manifest ceiling (`src/backup.ts:197,303–318,353–376`). I reproduced both failures with a reduced in-memory threshold. The final JSON fallback omits original files and cannot be restored directly (`src/Dialogs.tsx:129–133`).

Check projected UTF-8 JSON size before committing bulk imports. Warn early enough to save a complete copy. Test two small batches straddling a reduced limit, including escaped characters, and restore the prior library with its books.

## 4. Medium · Export includes more private writing than the counts suggest

`README.md:58–59` explains the scope. At export, `src/Dialogs.tsx:207–229` shows current counts. The unencrypted file can also contain deleted note history, Flow responses, Studio drafts and comparison answers (`src/backup.ts:165–195`). Unfinished editor drafts stay in the tab (`src/drafts.ts:10–43`).

Near **Export backup**, say “Unencrypted file. Includes saved responses and recent note history, even deleted text. Finish note and card drafts first.” Test a deleted note and active response alongside an unfinished card, checking both the disclosure and which text a restored copy contains.
