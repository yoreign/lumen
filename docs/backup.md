# Keep and check a personal library

## Before leaving a device

**Settings → Backups → Local library** shows this library’s address. A book with any highlights or margin comments counts as one reference note. The breakdown shows the total number of entries across reference notes. The backup preview uses the same counts.

Each browser profile has its own storage for that address. The HTML trial and the portable edition have separate libraries. Keep a backup outside the browser when moving between them.

1. Use **New** to finish any open notes, margin comments, flashcards, book recall attempts or paired Flow explanations. These drafts are private to the tab. Export and verification show how many are excluded. An exact match covers the saved library, including unfinished individual Flow and Studio writing. Wait for saves and check for warnings about other tabs.
2. Use **Settings → Backups → Export backup**. Keep the dated `.lumen` file in a private location outside the app folder. Keep the originals of your books and more than one recent backup.
3. Choose **Settings → Backups → Verify backup and check storage → Choose backup**. Select your download. Lumen checks the file and compares its record counts with this tab. Named maps are part of the board total. Reference and fleeting notes are part of the note total. Checking a file makes no changes to your library.
4. For stronger assurance, choose **Compare with library**. Lumen builds a fresh backup from this tab, checks the saved revision and compares all bytes, including the attachments. An exact match means your file matches the current complete export. A difference may come from a later edit, a changed reading position or export format, or even a different order of records. Check both copies before deciding what to keep.
5. After an exact match, you can choose **Remember check date**. This stores the time and library revision on this device, outside your backup. Settings flags changes after that check, including reading progress. Restoring a library clears the date. It records when you last compared the bytes. It cannot tell whether the file is still available.

Opening **Verify backup** also shows this browser's approximate site storage use when supported. Browser storage estimates include cached app files. The metadata estimate covers library records and is separate from book and image bytes. If available, requesting persistent storage may protect the library from automatic eviction. Browser policy determines whether the request succeeds. Manual deletion, private browsing and loss of the device can still remove the library.

In the [temporary trial](trial.md), use **Backup options → Export backup**, then **Verify backup → Choose backup**. Compare the file before closing or reloading. The trial keeps its library in memory and starts fresh on every reload. Use the portable edition for large collections.

## What moves with your library

- Books, reading positions, highlights, page comments and saved notes travel together. Notes retain their type, Inbox state, ordered sources, links and original placement.
- Full backups include recent edits and **Deleted reference entries**. The restore preview lists those recovery copies separately. Restoring an older backup can bring back something you later cleared from local history. [Review recovery and retention](history.md#deleted-reference-entries).
- Each named map travels with its Studio board, including the premise, ordered branches and reasons for placing notes. A deleted note keeps its place by ID. Restoring the original note from history can reconnect it.
- Flashcards keep their prompts, answers, diagrams, schedules and review history. Studying through a map uses the same flashcards. You can return to a saved map after restoring the library and start another review there.
- A saved single-note or passage Flow session includes its writing and any custom question for later. For a pair of notes, choose **Compare notes**, then save the main note, link or card you want to keep. The backup includes those saved results. An unfinished pair response stays in this tab.

## Restoring or updating

**Restore backup replaces the destination library.** Save drafts first to keep their links and citations. Under **Settings → Backups → Restore backup**, choose a trusted file. The preview compares the current tab with the file and marks any counts that would decrease. Even equal counts can mean different text, schedules, files or writing in progress.

Use **Export current library** in that preview to save a separate copy of the destination. Check that the download finished. You can cancel and verify that copy before returning to confirm replacement. If another tab changes the library before confirmation, Lumen refuses to replace it. Save any unfinished work and reload to check the latest version. To inspect an older library side by side, restore it in another browser profile or a local server with a different port.

Before changing the application version, read the [update guide](database-upgrade.md). A newer library may require the latest release at the same address. Finish or copy any edits before closing older tabs.

## Privacy and limits

- The file is **unencrypted**. It can also include study comparisons, active one-day checks and Studio writing. App preferences, search text and unsaved tab drafts stay outside the backup.
- Format 1 has no checksum. Formats 2 through 10 include a CRC-32 to detect accidental damage. A checksum cannot prove who created a file or whether a file is safe to open. Lumen checks records and attachment structure. It does not render every page of an imported book during verification.
- Lumen 2.4 uses [format 10](archive-design.md#format-10) for joined passages, underlines and the new color values. These fields can also occur in saved history and deleted reference entries. The app continues to accept older mint and rose colors.
- Lumen uses [format 9](archive-design.md#format-9) for new reference entry data, main note placement, related flashcards and structure note visibility. Named maps and explicit note types or filing decisions require at least format 8, even when only a history entry contains them. An unfinished Flow session with a custom question requires at least format 7. Other libraries use formats 2 through 5, or format 6 above 128 MiB of JSON metadata. Earlier releases can decline a newer file. Use the same release or a newer one at the destination.
- The limits include 512 MiB of framed metadata, two million records and 128 MiB per record. [Archive design](archive-design.md) covers additional limits. Bulk imports check projected backup capacity before writing. Available memory and disk space may be lower, especially if the browser needs all the book and image bytes in memory during a restore.

## If an export fails

Keep the tab open. If available, choose **Retry** to save your changes. Use **Backup → Export backup** from the warning, then **Download recovery copy** if prompted. A recovery file keeps readable records and files. Missing books and diagrams may be omitted while the text of citations and cards remains. A disconnected tab can only supply files still held in that tab.

Keep the original full backup. Open a recovery file in a separate browser profile to check what it contains before replacing a working library. If even the recovery export fails, Lumen can offer `Lumen-raw-data.json` for manual recovery of records. It contains no attachments and cannot be restored through **Restore backup**.

## If a reload interrupts writing

These recovery steps apply to the **portable edition**. Reloading the **temporary trial** clears its library and unfinished drafts. Finish your drafts and [export a verified backup](trial.md) before you leave that page.

If you see **Saving… Keep this tab open**, wait for the message to clear. For paired Flow writing, look under **New → Resume connection** in the same tab. If Studio is hiding the notes for a memory exercise, show sources there first. If the map or either member is gone, look for the response text under **New** under resumed drafts. Check the links before saving. **Draft until reload** means you need to save or copy the text now.

When navigation interrupts a single-note or passage Flow session or Studio writing, Lumen tries to preserve the latest text in this tab. On return, **Recover your writing** appears only for changes the library does not already contain.

- **Resume in Flow** or **Resume in Studio** reapplies your text after checking the original task and edited fields. A conflicting edit, a renamed board or a different stage prevents direct resumption. Concealed Studio writing stays separate from a blind attempt.
- **Keep as draft**, Escape or closing the dialog keeps a separate note draft under **New → Resume main note**. Save it before closing the tab. You can review the text before adding it to your library.

This fallback needs a page-exit event and enough available session storage. An abrupt browser or device failure can prevent it from running. It covers completed text input, without restoring a selection, opening a different question or applying a grade. An unsaved recovery draft is outside the exported library.
