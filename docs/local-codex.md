# Set up Lumen with local Codex

Extract the whole ZIP and open its folder in Codex, or open your checkout. Paste this request.

> Set up Lumen from Lumen-local if included, otherwise this folder. Follow its docs/local-codex.md. Verify the running app without opening my browser profile. Give me the local link, Moonlight option and restart instructions.

**Already studying in Lumen?** Before an update, finish drafts, export and [verify a backup](backup.md), then close old Lumen windows. Follow the [update guide](database-upgrade.md). Your library belongs to the browser profile and exact site address. Copying a project folder does not transfer it.

## Instructions for Codex

### 1. Choose a working folder

- **Lumen-Codex** includes two editions. Work in `Lumen-local`. Keep `Lumen-source` for future edits.
- **Source ZIP or Git clone** has both `package.json` and `package-lock.json`. Build from source even if an older `dist` exists.
- **Portable download** has `serve.mjs` and `dist/index.html` without those package files. Skip to step 3. It runs offline with Node.js 22.18+ or Python 3.8+.

Keep existing files, runtimes and settings intact. Skip system installs, startup tasks and port forwarding. Never inspect browser profiles, open books, change site data or import backups during setup.

### 2. Build only for source

If starting from Git without a local copy, clone into a new folder. Skip this step for either ZIP and existing checkouts.

```sh
git clone https://github.com/yoreign/lumen.git lumen
cd lumen
```

In a clean source folder, use **Node.js 24 LTS** with npm. Node.js 26 or newer also meets the source requirements. The install needs registry access or a populated npm cache. The build copies PDF and text recognition files even when npm install scripts are disabled.

```sh
npm ci
npm run build
```

`npm ci` replaces `node_modules` and the build regenerates `dist`. Use a separate clean copy if that would overwrite ongoing work. Use the production server below for daily study.

### 3. Start one server

With Node.js 22.18+ available, first run `node scripts/check-local.mjs`. It checks for required reading, OCR, local model and Moonlight assets, then compares all app files with the offline worker’s file list. If it fails, use a fresh extraction or rebuild from clean source.

Run one command in the chosen folder. Keep its terminal open and wait for **Lumen is ready**.

| Runtime                  | Foreground command                                          |
| ------------------------ | ----------------------------------------------------------- |
| Node.js                  | `node serve.mjs`                                            |
| Python on macOS or Linux | `python3 -IS launch/serve.py`                               |
| Python on Windows        | `py -3 -IS launch\serve.py` or `python -IS launch\serve.py` |

Reserve **http://127.0.0.1:4173/** for Lumen. If occupied, verify a known Lumen instance before reusing it. If another app owns the port or the copy differs, report the conflict. Leave the other process running and keep the address unchanged.

If the user wants [Codex study features](models.md#codex-with-chatgpt), use `node serve.mjs --codex` for the Node command above and on subsequent restarts. Check the CLI’s ChatGPT sign-in with `codex login status`. Keep ordinary setup and verification local. Do not submit a passage or a test prompt to verify sign-in.

### 4. Verify and hand back

In a second terminal, compare the served page and offline worker with this build.

- With Node.js, run `node scripts/check-local.mjs --running` in the same folder. This also repeats the file check.
- With Python alone, use `http.client.HTTPConnection("127.0.0.1", 4173, timeout=5)` to GET `/` and `/sw.js`. Require HTTP 200 and byte matches with `dist/index.html` and `dist/sw.js` respectively. Do not follow redirects.

Report the folder, command, checks performed and whether the server is still running. If the terminal cannot stay open, give the exact restart command. After saving, **Ctrl+C** in that terminal stops Lumen. For the next session, run the same command again or use the [portable launcher](portable.md).

## Connect Codex inside Lumen

Start the local server with `node serve.mjs --codex`. Open **Settings → General → AI assistance**. Select **Codex (ChatGPT)** under **AI connector** and choose **Check connection**. Look for **Connected to Codex using your ChatGPT sign-in.** If sign-in is missing, run `codex login`, choose ChatGPT and check again. The connection check sends no study content.

Use **Review main note** for a guiding question. Check the input and choose **Send to AI**. In a flashcard, choose **Draft with AI**, check the source and choose **Generate draft**. Each request is separate and uses your ChatGPT allowance. Apply a draft to edit it and choose **Save flashcard** to keep it.

## Open your library

1. Use your regular browser profile at [Lumen](http://127.0.0.1:4173/). Bookmark that exact address. Switching to `localhost`, a different port or another profile opens separate storage.
2. **Settings** should show **Lumen 2.3.0** or a newer installed version. Use [Settings → Updates](app-updates.md) for future compatible releases. If an older offline copy appears, leave the new server running, wait for the offline update, close all Lumen tabs and installed app windows, then reopen the same address. [Refresh an older copy](portable.md#refresh-an-older-copy) if needed. Keep site data intact.
3. To try the dark theme, select **Settings → General → Appearance → Moonlight** or open [Lumen in Moonlight](http://127.0.0.1:4173/?theme=moonlight).
4. On first use, open the [study guide](http://127.0.0.1:4173/#tour). On a return visit, check a familiar title. If it’s missing, verify the address and profile before making changes. The server checks above cannot see your library or cached browser version.
