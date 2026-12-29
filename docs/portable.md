# Lumen on your computer

Extract **Lumen-local.zip** into a folder you can keep. The app is already built. It needs a current browser and an existing copy of **Node.js 22.18+** or **Python 3.8+**. The launchers install nothing, open no browser, and serve the app only on this computer.

| System  | Start in the extracted Lumen-local folder |
| ------- | ----------------------------------------- |
| Windows | Double-click **Start Lumen.cmd**          |
| macOS   | Double-click **Start Lumen.command**      |
| Linux   | Run `sh "Start Lumen.command"`            |

Wait for **Lumen is ready**. On your first visit, open [the study guide](http://127.0.0.1:4173/#tour). For daily study, bookmark the plain address below.

```text
http://127.0.0.1:4173/
```

Choose **Settings → Open Lumen to → Last workspace** to return to your last book, note or workspace. The plain address follows this preference. A direct link such as `/#tour` always opens its own destination.

Keep the terminal open during your session. Finish your edits, wait for saving to complete, then press **Ctrl+C** in that terminal to stop. Start the same way next time.

## Keep your library

Your books, notes and review progress live in your **browser profile** under `http://127.0.0.1:4173`. Use the same regular browser window and profile. A different hostname, port, browser profile or hosted preview has its own storage. Copying the Lumen folder alone leaves your library behind.

1. Save your edits and choose **Settings → Export backup** regularly, especially before switching devices, updating Lumen or clearing site data. If you started in the hosted preview, export there before leaving it.
2. Check your downloaded `.lumen` file with [Verify backup](backup.md). Keep several copies somewhere private, outside Lumen's folder. A partial recovery file can omit books or diagrams.
3. To move a library, open Lumen at the destination and export anything you want to keep there first. **Restore backup replaces the destination library.** Choose **Settings → Restore backup**, check the counts, confirm and wait for **Backup loaded** before refreshing or closing.

Before upgrading, [read the update steps](database-upgrade.md), finish edits and close old Lumen tabs. Keep the same address and browser profile.

## If startup stalls

- **Port in use** — Check for an existing Lumen terminal. If you recognize it, use its address. Otherwise close the conflicting server before restarting Lumen. Reserve port 4173 for Lumen to keep its storage private.
- **Launcher unavailable** — From a terminal in the extracted folder, use one of the direct commands below with an installed runtime. Opening `dist/index.html` directly bypasses the local server and will not work.
- **Missing files** — Extract the entire ZIP again. Keep `dist`, `launch` and `serve.mjs` together and save personal files outside `dist`.

| Runtime                    | Command                       |
| -------------------------- | ----------------------------- |
| Node.js on any system      | `node serve.mjs`              |
| Python on macOS or Linux   | `python3 -IS launch/serve.py` |
| Python launcher on Windows | `py -3 -IS launch\serve.py`   |
| Python on Windows PATH     | `python -IS launch\serve.py`  |

## For developers

In **Lumen-source**, use Node.js 22.18+ and run `npm ci` to install dependencies, then `npm run release` to build and verify both archives under `release/`. The source launchers live under `launch/`. A Git checkout packages tracked files. An extracted source archive uses `scripts/source-files.json` without requiring Git. Review that list when adding source files.

On Linux or macOS, `node --test tests/portable.mjs` checks small archives, both foreground servers, port conflicts and restarts. It uses Git, unzip, Python and loopback ports 4216 and 4217.

To rehearse a real offline update, install the Chromium test browser and run `node tests/update.mjs path/to/older/dist dist` in Lumen-source. Supply different builds. The test uses a fresh browser profile on a temporary local port. It compares all records and attachment bytes before and after updating offline.
