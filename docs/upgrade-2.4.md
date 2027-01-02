# Update Lumen 2.3.0 to 2.4.0

[Print the two-page upgrade and reading guide](../output/pdf/lumen-2.4-upgrade.pdf) to follow the update screens and keep the reader shortcuts handy.

If your local client already shows **2.3.0** in Settings, you can update it in place. Leave the Python or Node launcher running. Use the same browser profile and address throughout. The usual address is `http://127.0.0.1:4173/`. A different port or switching from `127.0.0.1` to `localhost` opens separate browser storage.

## Install the update

1. Finish your drafts under **New**, save your work and finish or leave active reviews. Close any other Lumen tabs and app windows.
2. Choose **Settings → Updates → Check for updates**. Look for **Lumen 2.4.0**.
3. Choose **Back up first**. Keep the dated `.lumen` file private, outside the app folder. In **Settings → Backups → Verify backup and check storage → Choose backup**, select that file. Use **Compare with library** to check the saved records and attachments. If the check fails, [resolve the backup issue](backup.md) before updating.
4. Once you see **Exact match**, close the verification window. Reopen **Settings → Updates → Check for updates**, then choose **Install update**. When 2.4.0 is installed, choose **Reload Lumen**. Leave Settings open until the page reloads. It’s normal for the version badge to show 2.3.0 until then. An offline copy can take a little longer to refresh.
5. Confirm **Lumen 2.4.0** in Settings and open a familiar book, note and card. Your saved library upgrades automatically. Keep the pre-update backup. **Restore backup** replaces your library and is unnecessary for a normal update.

Your books, notes, cards and highlights stay in your browser. The update changes the app files served by this launcher. The [library upgrade](database-upgrade.md) prevents 2.3.0 and older apps from writing to the upgraded library. Keep using the newer version.

## Try the reader

- Open your book, visit a note, Flow or Studio and click **Library**. You should return to your page and scroll position. Click **Library** again for the shelves. The first time you update from 2.3, Lumen can use that version’s last deliberate book opening to resume reading.
- In the book, use **h / l** for previous / next and **j / k** to scroll. Press **?** for shortcuts. **Shift+L** now cites the selected passage in an existing main note.
- Select text and use **Shift+H** for a highlight or **u** for an underline. Choose yellow, green, red or blue. On a phone, tap **Marked** to change color. Earlier mint and rose marks appear as green and red.
- Choose **Margin → Edit comment** on a quoted entry to change the color or switch between **Highlight** and **Underline**. Choose **None** to hide the mark and keep the reference. **Save comment** saves the text and style together.
- Select the first excerpt and choose **Join** or press **+**. Select the second and choose **Highlight** or **Underline**. The chain in the margin connects both parts. Tap either to see the combined quotation, with an ellipsis in place of the skipped text. See [joining passages](reading.md#join-passages).

## If the update is unavailable

- **Launcher unavailable** means you may be using an offline copy or a server without update support. Start the original launcher and reopen the same address. The temporary HTML trial, development server and hosted previews cannot install local updates.
- If the download or offline refresh fails, keep your site data. Follow [update recovery](app-updates.md#what-if-the-update-cannot-finish).
- For a manual upgrade, first save and verify your backup as above. Download **Lumen-local.zip** from [the 2.4.0 release](https://github.com/yoreign/lumen/releases/tag/v2.4.0) and extract it into a separate folder. Close Lumen, stop the old server, then [launch the new folder](portable.md) at the original address. Use the same browser profile. If the old version still appears, [refresh the offline copy](portable.md#refresh-an-older-copy).
- If a library appears empty, check the original browser profile, hostname and port before doing anything else. **Do not clear site data.**
