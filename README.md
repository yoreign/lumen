# Lumen

A personal, local-first study library with three ways to work. Desk starts with reading and due reviews. Atlas explores connections spatially. Flow guides an explanation from memory, comparison and revision.

[Try all three in ten minutes](docs/try-lumen.md) · [Reading and margin notes](docs/reading.md) · [Learning science](docs/science.md) · [Cards and Anki text exchange](docs/cards.md) · [Verification](docs/review.md)

## Run the portable edition

Extract the ZIP first. If you have Node.js 22.18 or newer, open a terminal in the extracted folder and run the following command. The compiled app has no package installation step.

```sh
node serve.mjs
```

Open [Desk](http://127.0.0.1:4173/#desk), [Atlas](http://127.0.0.1:4173/#atlas) or [Flow](http://127.0.0.1:4173/#flow) in a current browser. If you have Python 3 instead, `python3 -m http.server 4173 --bind 127.0.0.1 --directory dist` serves the same files. Keep the terminal open while studying, or enable offline access from Settings. Do not double-click dist/index.html. The app needs a web origin.

Use the same hostname, port and browser profile on each visit. The hosted preview and the local edition have separate storage. **Export a .lumen backup before moving between them.** Use Settings to restore it on the other origin.

## Build from source

Node.js 22.18+ and npm are required. The project was developed with Node 24. The install step copies local PDF fonts, character maps, color profiles and WebAssembly codecs into the ignored public/pdfjs directory.

```sh
npm ci
npm run dev
npm test
npm run build
npm start
```

The development server and production server are separate foreground processes. Stop each with Ctrl+C. The production server reads dist at startup. After rebuilding, restart it and close earlier tabs if an offline worker is active.

For browser tests, run `npx playwright install chromium` when your system lacks Chromium, then `npm run e2e`. To exercise extra engines with Playwright dependencies installed, run `LUMEN_BROWSER=firefox npm run test:browser` or `LUMEN_BROWSER=webkit npm run test:browser`. See [review notes](docs/review.md) for environment details.

## What is local

- IndexedDB holds the library and book bytes. Updates check the last committed revision in a write transaction. Idle workspaces refresh when they receive a revision from another tab. Work in one active editor, reader or review session at a time. If a second tab conflicts, export its unsaved work before reloading. The recovery copy is available when a book file disappeared.
- The optional offline worker caches static app assets. No study content is sent to a server. External references open only when followed. Neither a browser profile nor a backup is an encrypted vault.
- Backups include original book files. Version two checks the entire file with CRC-32 to detect accidental corruption. The app still reads version one. This check cannot authenticate a file, so use trusted backups. Use a private storage location. Clearing site data, browser eviction, private browsing and switching devices can make a library unavailable. Keep several generations of backup.
- The study techniques have research support. This combination of features has not been tested for learning outcomes. Review estimates are model predictions and depend on honest grading.

## Format limits

- One unlocked PDF or EPUB per import, up to 256 MiB. EPUB content is reconstructed from a safe subset. Complex publisher layouts, multimedia and scripts may be omitted. Scans support page notes without OCR. A text layer is required for selecting words.
- Markdown import uses file stems as titles, skips duplicate titles, and resolves simple `[[Title]]` links. It does not import an entire vault’s plug-ins, folders or attachments. Unzip exported Markdown before reimporting. A .lumen backup preserves the full study data.
- Anki transfer supports plain-text questions and answers. Packages, audio, scheduling history and custom templates are outside the text format.
- The example guides are short original teaching texts. Their reading percentages and relative note ages simulate a populated desk and can be removed from Settings.

## Project records

[Plan](PLAN.md) · [Implementation checklist](CHECKLIST.md) · [Third-party notices](THIRD-PARTY.txt)
