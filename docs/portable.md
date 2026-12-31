# Lumen on your computer

Extract **Lumen-local.zip** into a folder you can keep. If you downloaded **Lumen-Codex.zip**, extract it and open **Lumen-Codex/Lumen-local** or follow the [local Codex guide](local-codex.md).

The app is already built. It needs a current browser and an existing copy of **Node.js 22.18+** or **Python 3.8+**. The launchers start the app on this computer. No package installation or automatic browser launch is needed.

| System  | Start in the extracted Lumen-local folder |
| ------- | ----------------------------------------- |
| Windows | Double-click **Start Lumen.cmd**          |
| macOS   | Double-click **Start Lumen.command**      |
| Linux   | Run `sh "Start Lumen.command"`            |

Wait for **Lumen is ready**. On your first visit, open [the study guide](http://127.0.0.1:4173/#tour). For daily study, bookmark the plain address below.

```text
http://127.0.0.1:4173/
```

Choose **Settings → General → Open Lumen to → Last workspace** to return to your last book, note or workspace. The plain address follows this preference. A direct link such as `/#tour` always opens its own destination.

Keep the terminal open during your session. Finish your edits, wait for saving to complete, then press **Ctrl+C** in that terminal to stop. Start the same way next time.

## Keep your library

Your books, notes and review progress live in your **browser profile** under `http://127.0.0.1:4173`. Use the same regular browser window and profile. A different hostname, port, browser profile or hosted preview has its own storage. Copying the Lumen folder alone leaves your library behind.

1. Save your edits and choose **Settings → Backups → Export backup** regularly, especially before switching devices, updating Lumen or clearing site data. If you started in the hosted preview, export there before leaving it.
2. Check your downloaded `.lumen` file with [Verify backup](backup.md). Keep several copies somewhere private, outside Lumen's folder. A partial recovery file can omit books or diagrams.
3. To move a library, open Lumen at the destination and export anything you want to keep there first. **Restore backup replaces the destination library.** Choose **Settings → Backups → Restore backup**, check the counts, confirm and wait for **Backup loaded** before refreshing or closing.

For the local edition, choose **Settings → Updates → Check for updates**. See [update Lumen in place](app-updates.md) for backup, installation and recovery. If your launcher predates 2.3.0, [read the manual upgrade steps](database-upgrade.md) first. Keep the same address and browser profile.

## Refresh an older copy

Look for **Lumen 2.3.0** or the newer installed version in **Settings**. If the old release still appears, keep the new server running and let **Settings → Offline** finish updating. Close every Lumen tab and installed app window, then reopen the same address and check the version.

If the old version persists, verify the new server first with the [local checks](local-codex.md#4-verify-and-hand-back). With a verified backup and that server still running, choose **Settings → Offline → Disable offline access → Remove offline files**. This removes only the cached app. Reopen Lumen and enable offline access again if desired. **Do not clear browser site data.** It contains your library.

## If startup stalls

- **Port in use** — Verify an existing Lumen terminal with the [local checks](local-codex.md#4-verify-and-hand-back) before reusing it. Leave any unknown process running. Keep port 4173 reserved for Lumen and wait until it is available.
- **Launcher unavailable** — From a terminal in the extracted folder, use one of the direct commands below with an installed runtime. Opening `dist/index.html` directly bypasses the local server and will not work.
- **Missing files** — Extract the entire ZIP again. Keep `dist`, `launch`, `scripts` and `serve.mjs` together and save personal files outside `dist`.

| Runtime                    | Command                       |
| -------------------------- | ----------------------------- |
| Node.js on any system      | `node serve.mjs`              |
| Python on macOS or Linux   | `python3 -IS launch/serve.py` |
| Python launcher on Windows | `py -3 -IS launch\serve.py`   |
| Python on Windows PATH     | `python -IS launch\serve.py`  |

## For developers

For a source build, use **Node.js 24 LTS** with npm. Node.js 26 or newer also meets the dependency requirements. In **Lumen-source**, run `npm ci` to install dependencies, then `npm run release` to build and check three archives and one app update under `release/`.

- **Lumen-local.zip** contains the compiled app and launchers.
- **Lumen-source.zip** contains the editable project.
- **Lumen-Codex.zip** includes both editions and setup instructions for local Codex.
- **Lumen-update-v1.gz** contains [the verified in-app update](app-updates.md#preparing-a-compatible-build). Keep it compressed.

The source launchers live under `launch/`. A Git checkout packages tracked files. An extracted source archive uses `scripts/source-files.json` without requiring Git. Review that list when adding source files.

On Linux or macOS, `node --test tests/portable.mjs` checks small archives, both foreground servers, port conflicts and restarts. It uses Git, unzip, Python and loopback ports 4216 and 4217.

To rehearse a real offline update, install the Chromium test browser and run `node tests/update.mjs path/to/older/dist dist` in Lumen-source. Supply different builds. The test uses a fresh browser profile on a temporary local port. It compares all records and attachment bytes before and after updating offline.
