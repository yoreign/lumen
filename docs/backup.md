# Keep and check a personal library

## Before leaving a device

1. Finish any open note, margin or card drafts. Wait for saves and check for warnings about other tabs. Drafts are temporary and private to the tab.
2. Use **Settings → Export backup**. Keep the dated `.lumen` file in a private location outside the app folder. Keep the originals of your books and more than one recent backup.
3. Choose **Settings → Verify backup and check storage**. Select your download. Lumen checks the file and shows how many books, notes, highlights, cards, review records, boards and note versions it found. This makes no changes to your library.
4. For stronger assurance, choose **Compare with library**. Lumen builds a fresh backup from this tab, checks the saved revision and compares all bytes, including the attachments. An exact match means your file matches the current complete export. A difference may come from a later edit, a changed reading position or export format, or even a different order of records. Check both copies before deciding what to keep.

Opening **Verify backup** also shows this browser's approximate site storage use when supported. Browser storage estimates include cached app files. The metadata estimate covers library records and is separate from book and image bytes. If available, requesting persistent storage may protect the library from automatic eviction. Browser policy determines whether the request succeeds. Manual deletion, private browsing and loss of the device can still remove the library.

## Restoring or updating

**Restore backup replaces the destination library.** Export what you want to keep from the destination first. Under **Settings → Restore backup**, choose a trusted file, check the counts, then confirm. To inspect an older library side by side, restore it in another browser profile or a local server with a different port.

Before changing the application version, read the [update guide](database-upgrade.md). A newer library may require the latest release at the same address. Finish or copy any edits before closing older tabs.

## Privacy and limits

- The file is **unencrypted**. It can include annotations, your saved text, answers, comparison sessions, active one-day checks, board drafts, review history and recent note versions, including deleted notes. In-progress note and card edits, app preferences, search text and per-tab margin drafts are outside the backup.
- Format 1 has no checksum. Formats 2 through 7 include a CRC-32 to detect accidental damage. A checksum cannot prove who created a file or whether a file is safe to open. Lumen validates records and attachment structure. It does not render every page of an imported book during verification.
- A recovery file may omit unreadable attachments. A file from a disconnected tab can include only the records and attachments still available in that tab. Restore recovery files separately before using them to replace a full library.
- A full export uses the earliest compatible current format. Above 128 MiB of JSON metadata, format 6 stores the records in frames. If an unfinished Flow session contains a custom question for later, the file uses format 7. Older releases will ask for an update. Finishing the session saves your question with the resulting note. The limits include 512 MiB of framed metadata, two million records and 128 MiB per record. [Archive design](archive-design.md) covers additional structural limits. Available memory and disk space may be lower. Bulk imports check projected backup capacity before writing.

## If a reload interrupts writing

If you see **Saving… Keep this tab open**, wait for the message to clear. For a failed write, use **Retry** or download a recovery copy. When navigation interrupts Flow or Studio writing, Lumen tries to preserve the latest text in this tab. On return, **Recover your writing** appears only for changes the library does not already contain.

- **Resume in Flow** or **Resume in Studio** reapplies your text after checking the original task and edited fields. A conflicting edit, a renamed board or a different stage prevents direct resumption. Concealed Studio writing stays separate from a blind attempt.
- **Keep as draft**, Escape or closing the dialog keeps a separate note draft under **New → Resume note**. Save it before closing the tab. You can review the text before adding it to your library.

This fallback needs a page-exit event and enough available session storage. An abrupt browser or device failure can prevent it from running. It covers completed text input, without restoring a selection, opening a different question or applying a grade. An unsaved recovery draft is outside the exported library.
