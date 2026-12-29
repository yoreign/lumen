# Updating a local library

Opening this release upgrades the browser library in place. **Keep using the same browser profile and the same address.** The portable default is `http://127.0.0.1:4173/`. The hosted preview and your local copy have separate libraries.

## Before opening the new release

1. Finish editing, wait for saves and use **Settings → Export backup**. Keep the dated `.lumen` file somewhere private. Keep the originals of your books too.
2. Close all Lumen tabs and installed app windows. For the portable edition, stop the old server and start the new one using [the portable guide](portable.md).
3. Reopen Lumen and check a familiar note, book and card. If an offline update is waiting, close all Lumen windows again and reopen with the new server running.

## If a tab needs attention

- **Updating your library** means another connection is still open. Save or copy any work in the older window before closing it. The update continues automatically when that connection closes.
- **This tab lost its library connection** means further edits stay in that tab. Copy unfinished text before closing. Choose **Backup → Export backup**, then **Download recovery copy** if prompted. This partial copy can include unsaved notes and pending files. Books and diagrams available only on disk are omitted. Earlier releases may show only a save error or have fewer recovery options.
- **Your library uses a newer Lumen version** means that release cannot open the saved library. Use the latest release at the same address. Keep your browser’s site data. Clearing it can delete your work.

**Restore backup replaces the destination library.** Export the current library first. To compare a partial recovery with saved work, restore the recovery file in a separate browser profile and copy over only what you need.

## Compatibility details

IndexedDB version 4 keeps the stores, block keys, revision and attachment bytes from versions 2 and 3 in place. Older releases could lose a custom question when finishing or backing up an unfinished Flow response. Once the upgrade completes, the browser rejects attempts to open versions 1, 2 or 3 with `VersionError`.

Backup versions are independent. An unfinished Flow response with a custom question uses `.lumen` version 7 so earlier releases decline the file. Use the current release when moving your library between addresses or browser profiles.

An upgrade adds the missing stores for version 1. The first successful load converts its manifest and removes the old row in a single transaction. An interrupted conversion leaves the original manifest for a retry. An incomplete schema aborts the upgrade. A missing revision alongside surviving data stops initialization.

The browser can finish transactions queued before a connection closes. After a version change, this release keeps the closed tab marked disconnected, even if a queued save finishes or the upgrade is canceled. Reopen the current release to get a fresh connection.
