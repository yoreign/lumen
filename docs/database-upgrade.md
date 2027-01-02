# Updating a local library

Opening Lumen upgrades your browser library in place. **Keep using the same browser profile and the same address.** The portable default is `http://127.0.0.1:4173/`. The hosted preview and your local copy have separate libraries. To move from the temporary trial, [export and restore a backup](backup.md) before closing the trial.

## Updating from the app

For Lumen 2.3.0, see [updating to 2.4.0](upgrade-2.4.md). When **Settings → Updates** is available, follow [the in-app update steps](app-updates.md). The local launcher can install compatible browser builds without a rebuild. The steps below also apply when switching from an older launcher.

## Before opening the new release

1. Finish editing and wait for saves. Save any unfinished note, card, margin or paired Flow response you want to keep. These drafts stay in the tab. Use **Settings → Backups → Export backup** and [verify the download](backup.md). Keep the dated `.lumen` file and the original books somewhere private.
2. Close all Lumen tabs and installed app windows. For the portable edition, stop the old server and start the new one using [the portable guide](portable.md).
3. Reopen Lumen and check a familiar note, book and card. If an offline update is waiting, close all Lumen windows again and reopen with the new server running. Check the release number in **Settings** before restoring a backup made in 2.0.

## If a tab needs attention

- **Updating your library** means another connection is still open. Save or copy any work in the older window before closing it. The update continues automatically when that connection closes.
- **This tab lost its library connection** means further edits stay in that tab. Copy unfinished text before closing. Choose **Backup → Export backup**, then **Download recovery copy** if prompted. This partial copy can include unsaved notes and pending files. Books and diagrams available only on disk are omitted. Earlier releases may show only a save error or have fewer recovery options.
- **Your library uses a newer Lumen version** means that release cannot open the saved library. Use the latest release at the same address. Keep your browser’s site data. Clearing it can delete your work.

**Restore backup replaces the destination library.** Export the current library first. To compare a partial recovery with saved work, restore the recovery file in a separate browser profile and copy over only what you need.

## Compatibility details

Lumen 2.4 uses **IndexedDB version 7**. Upgrading from 2.3 leaves the existing stores, records, book files and attachments in place. A version 6 client can’t write to the upgraded library. This protects joined quotations, underlines and the new colors. Lumen displays earlier mint and rose marks as green and red without rewriting your quotations.

Lumen 2.2.1 lowercases and deduplicates topic tags when opening an earlier library or restoring a backup. This update covers saved notes, earlier versions and recoverable entries. It preserves the words in quotations, comments and titles, along with named decks and Topic hubs. Your current tags supply autocomplete suggestions.

Lumen 2.2 uses IndexedDB version 6. A library at version 2, 3, 4 or 5 keeps its stores, block keys and attachment bytes in place. Once it completes, the browser rejects attempts to open database versions 1 through 5 with `VersionError`. This prevents older apps from dropping new source links, branching IDs, Inbox flags or deleted reference entries. The saved library is never cleared during an upgrade. Earlier independent highlights appear in the book’s reference note.

Backup versions are independent. Joined passages, underline styles and new color values require [backup format 10](archive-design.md#format-10). Reference entry links, ordered sources, main note placement, structure note visibility and saved recovery copies require [backup format 9](archive-design.md#format-9). A named map or an explicit note type or filing decision needs at least format 8. An older note version in history can also require format 8. A custom question in an unfinished Flow session requires at least format 7. A library without these fields can still export an earlier format after the database upgrade.

An upgrade adds the missing stores for version 1. The first successful load converts its manifest and removes the old row in a single transaction. An interrupted conversion leaves the original manifest for a retry. An incomplete schema aborts the upgrade. A missing revision alongside surviving data stops initialization.

The browser can finish transactions queued before a connection closes. After a version change, this release keeps the closed tab marked disconnected, even if a queued save finishes or the upgrade is canceled. Reopen the current release to get a fresh connection.
