# Keep and check a personal library

## Before leaving a device

**Settings → Local library** shows this library’s address. Each browser profile has its own storage for that address. A private preview and the downloaded app on your computer have separate libraries. Keep a backup outside the browser when moving between them.

1. Finish any open note, margin or card drafts. Wait for saves and check for warnings about other tabs. Drafts are temporary and private to the tab.
2. Use **Settings → Export backup**. Keep the dated `.lumen` file in a private location outside the app folder. Keep the originals of your books and more than one recent backup.
3. Choose **Settings → Verify backup and check storage**. Select your download. Lumen checks the file and shows how many books, notes, highlights, cards, distinct card images, review records, boards and note versions it found. This makes no changes to your library.
4. For stronger assurance, choose **Compare with library**. Lumen builds a fresh backup from this tab, checks the saved revision and compares all bytes, including the attachments. An exact match means your file matches the current complete export. A difference may come from a later edit, a changed reading position or export format, or even a different order of records. Check both copies before deciding what to keep.

5. After an exact match, you can choose **Remember check date**. This stores the time and library revision on this device, outside your backup. Settings flags changes after that check, including reading progress. Restoring a library clears the date. It records when you last compared the bytes. It cannot tell whether the file is still available.

Opening **Verify backup** also shows this browser's approximate site storage use when supported. Browser storage estimates include cached app files. The metadata estimate covers library records and is separate from book and image bytes. If available, requesting persistent storage may protect the library from automatic eviction. Browser policy determines whether the request succeeds. Manual deletion, private browsing and loss of the device can still remove the library.

## Restoring or updating

**Restore backup replaces the destination library.** Save unfinished notes and cards first to keep their links. Under **Settings → Restore backup**, choose a trusted file. The preview compares the current tab with the file and marks any counts that would decrease. Even equal counts can mean different text, schedules, files or writing in progress.

Use **Export current library** in that preview to save a separate copy of the destination. Check that the download finished. You can cancel and verify that copy before returning to confirm replacement. If another tab changes the library before confirmation, Lumen refuses to replace it. Save any unfinished work and reload to check the latest version. To inspect an older library side by side, restore it in another browser profile or a local server with a different port.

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
