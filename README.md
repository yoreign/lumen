# Lumen

Follow an idea from a page to something you can explain. Lumen keeps your books, reference notes, main notes and flashcards in one local library.

[Set up with local Codex](LOCAL-SETUP.md) · [Build from source](#build-from-source) · [Try a study session](docs/try-lumen.md)

![Lumen’s Desk in Moonlight. The sidebar marks Desk as active. A review of 12 flashcards, three books in progress and recent notes are visible.](docs/moonlight.webp)

Use the [sidebar](docs/navigation.md) to switch workspaces. On a phone, open it from the top left. Use the top bar to search the whole library or pick up an unfinished draft under **New**.

Choose **Settings → General → Appearance → Moonlight** or press **Ctrl+K** or **⌘K**, type **Moonlight** and press **Enter**. In the reader, **Auto** follows your theme. You can also keep a fixed page color for reading.

[Read the method](docs/method.md) · [Explore Connections](docs/connections.md) · [Build a map and write from it](docs/maps.md) · [Understand the optional models](docs/models.md)

**Library** reopens your book where you left it. Choose **Library** again to browse all books. Press **?** in the reader for a shortcut guide. **h/l** turn pages or sections and **j/k** scroll.

Each book has one **reference note**. Select text and press **Shift+H** to highlight or **u** to underline. Use **+** to [join separate passages](docs/reading.md#join-passages) in one quote. You can change the color and style while you [edit the margin comment](docs/reading.md#write-in-the-margin). Flag the entry to send it to your **Inbox**. Fleeting notes also arrive there. Either starting point can lead to a main note, a flashcard, or both.

Write one idea in your own words. **Connections** shows how main notes branch and link. Choose entry points in a **Topic hub** or order an argument in a **structure note**. Flow invites an explanation before revealing the source. Studio keeps the outline beside your writing. Desk shows the flashcards due today.

[Take one idea through Lumen in ten minutes](docs/try-lumen.md) · [Reading and margin notes](docs/reading.md) · [Learning science](docs/science.md) · [Flashcards](docs/cards.md) · [Verification](docs/review.md) · [Data recovery](docs/durability-review.md)

[One-day check](docs/forecast.md) · [Personal comparison](docs/comparison.md) · [Discover connections](docs/discovery.md) · [Flow](docs/flow.md) · [Studio](docs/studio.md) · [Reference notes by book](docs/book-notebook.md) · [Try the PDF workbook](docs/workbook.md) · [Math](docs/math.md) · [Note history](docs/history.md) · [Anki packages](docs/anki.md) · [Markdown transfer](docs/markdown.md) · [Evidence review](docs/evidence-review.md)

[Keyboard navigation](docs/navigation.md) · [Search](docs/search.md) · [Import books](docs/importing.md) · [Build a shelf](docs/shelves.md) · [Work through highlights](docs/highlights.md) · [Extract a linked idea](docs/linked-ideas.md) · [Read your review results](docs/insights.md)

## Set up with local Codex

Open the extracted **Lumen-Codex** folder, a single edition or a Git checkout in local Codex. Paste this [setup request](docs/local-codex.md).

> Set up Lumen from Lumen-local if included, otherwise this folder. Follow its docs/local-codex.md. Verify the running app without opening my browser profile. Give me the local link, Moonlight option and restart instructions.

Starting in an empty folder? The [copyable prompt](LOCAL-SETUP.md) includes the GitHub URL. For an offline installation, use **Lumen-Codex.zip** or **Lumen-local.zip**. GitHub’s **Download ZIP** contains source code and needs a build.

## Open the temporary trial

The [two-sided keyboard guide](output/pdf/lumen-keyboard-guide.pdf) takes you through one practice session and lists the shortcuts on the reverse.

Download **Lumen-trial.html** and open the saved file in desktop Firefox or another browser that permits local HTML. No installation or internet connection is needed. In **Study guide** choose **Read the passage → See linked main note → Add sample structure note**. Use **J/K** to move, **F** to explain a pair, then **W** to write.

**Closing or reloading the trial clears your work.** Finish drafts. Choose **Backup options → Export backup** and verify the download before closing. See [keeping trial work](docs/trial.md).

## Run the portable edition

Extract **Lumen-local.zip** first. You'll need a current browser and either Node.js 22.18+ or Python 3.8+. The compiled app needs no package installation.

| Platform | Launch from the extracted Lumen-local folder |
| -------- | -------------------------------------------- |
| Windows  | Double-click **Start Lumen.cmd**             |
| macOS    | Double-click **Start Lumen.command**         |
| Linux    | Run `sh "Start Lumen.command"`               |

For a terminal launch, use `node serve.mjs` or `python3 -IS launch/serve.py`. See [running the portable edition](docs/portable.md) for troubleshooting.

To use [Codex with your ChatGPT sign-in](docs/models.md#codex-with-chatgpt), start the Node server with `node serve.mjs --codex`. Choose **Settings → General → AI assistance → AI connector** and select **Codex (ChatGPT)**. The connector is optional. In a note editor, start with a guiding question. In a flashcard editor, choose a recall goal and the side you want to draft. Review the input before choosing **Generate draft** for flashcards or **Send to AI** for other tasks. Sending requires internet access. You decide what to keep.

Start with the [interactive study guide](http://127.0.0.1:4173/#tour) or open [Desk](http://127.0.0.1:4173/#desk), [Moonlight](http://127.0.0.1:4173/?theme=moonlight), [Maps](http://127.0.0.1:4173/#maps), [Connections](http://127.0.0.1:4173/#atlas), [Flow](http://127.0.0.1:4173/#flow) or [Studio](http://127.0.0.1:4173/#studio) in a current browser. Keep the terminal open while studying, or enable offline access from Settings. Do not double-click dist/index.html. The app needs a web origin.

Use the same hostname, port and browser profile on each visit. The HTML trial and local edition have separate storage. Import an exported trial backup under **Settings → Backups → Restore backup**. **This replaces the destination library.** Export anything you want to keep there first. Open [Personal comparison](http://127.0.0.1:4173/#compare) for an optional two-week study plan.

## Update from Lumen

To [upgrade from 2.3.0 to 2.4.0](docs/upgrade-2.4.md), leave your local launcher running and open **Settings → Updates → Check for updates**. You can back up first, install a compatible stable build, and reload when ready. Lumen checks GitHub only on request. Keep the same browser profile and address. See the [printable upgrade guide](output/pdf/lumen-2.4-upgrade.pdf) and [update recovery steps](docs/app-updates.md).

## Build from source

Clone [yoreign/lumen](https://github.com/yoreign/lumen) with Git, or use **Lumen-source.zip**. Start in the folder that contains `package.json`.

Use **Node.js 24 LTS** with npm for source builds and tests. Node.js 26 or newer also meets the dependencies’ engine requirements. The build copies PDF.js assets into `public/pdfjs` and the text recognition engine and English model into `public/ocr`, even if npm install scripts are disabled. Git ignores both generated directories.

```sh
npm ci
npm run build
node scripts/check-local.mjs
npm start
```

To generate the three [downloadable editions](docs/portable.md#for-developers) and the verified app update package, run `npm run release` after `npm ci`. The full handoff is `release/Lumen-Codex.zip`.

In a second terminal, run `node scripts/check-local.mjs --running` to compare the live page and offline worker with this build. Stop the server with Ctrl+C. On startup it selects the newest validated version from the original build and the two update files. Use `node serve.mjs --dir dist` to test the original build without loading or installing updates. Save your work and close earlier tabs before an update.

For development, use `npm run dev` on its own origin. If you skipped install scripts and haven’t built yet, run `node scripts/assets.mjs` first. Run `npm test` for the unit suite and `node --test tests/codex.mjs tests/portable.mjs tests/check-local.mjs tests/update-bundle.mjs tests/updates.mjs` for the connector, launchers and setup checks. After a build, `node --test tests/update-journey.mjs` rehearses an in-app upgrade with Chromium and compares library backups.

For browser tests, run `npx playwright install chromium` when your system lacks Chromium, then `npm run e2e`. To exercise extra engines with Playwright dependencies installed, run `LUMEN_BROWSER=firefox npm run test:browser` or `LUMEN_BROWSER=webkit npm run test:browser`. See [review notes](docs/review.md) for environment details.

After building, run `node tests/painted-marks.mjs` to check the actual colors and thickness of joined highlights and underlines in EPUBs and PDFs. It compares before and after screenshots of two selected words and one skipped word in Day and Moonlight. Set `LUMEN_BROWSER=firefox` or `LUMEN_BROWSER=webkit` for the other engines.

To build the optional self-contained HTML trial from source, run `npm run trial` after `npm ci`. The output is `release/Lumen-trial.html`. `node tests/trial.mjs` exercises an isolated file copy in a browser that permits local HTML. The [trial notes](docs/trial.md) cover the available engines and scope.

## Rebuild the visual guide

The standalone **Lumen-tour.html** follows a question from the margin of a book to a map, an explanation and a piece of writing. Its 12 steps each include a desktop and phone view from an isolated example library. Press **M** to compare Day and Moonlight, **1** to **4** for workspaces, **J** or **K** to step, **P** for the phone view and **F** to enlarge. Open Quick start to jump into a running copy of the portable edition.

To recreate the guide after a production build, use the following commands with Chromium available. The gallery embeds WebP images when ImageMagick’s `convert` is available. Otherwise it uses the original PNGs. The verification step tests the standalone document with networking off. The last step makes a one-page overview from the same study session.

```sh
node scripts/screens.mjs
node scripts/screens.mjs dist release/moonlight moonlight
node scripts/gallery.mjs release/screens release/Lumen-tour.html release/moonlight
node tests/gallery.mjs
node scripts/overview.mjs release/moonlight release/Lumen-overview.jpg moonlight
```

The [printable keyboard guide](output/pdf/lumen-keyboard-guide.pdf) and [lake workbook](output/pdf/lake-feedback.pdf) are included in each edition. To regenerate them from the source after `npm ci`, use Python with ReportLab, Pillow with WebP support, fontTools and Brotli. Run `python3 scripts/keyboard-guide.py` and `python3 scripts/field-guide.py`. The app uses the included workbook, so rebuild the app after changing it.

## What is local

[Keep and verify a backup](docs/backup.md) · [Upgrade safely](docs/database-upgrade.md) · [Recover diagram drafts](docs/figure-drafts.md)

- IndexedDB holds the library and book bytes. Updates check the last committed revision in a write transaction. Idle workspaces refresh when they receive a revision from another tab. Work in one active editor, reader or review session at a time. If a second tab conflicts, export its unsaved work before reloading. The recovery copy is available when a book file disappeared.
- The optional offline worker caches static app assets. In Settings, check or repair the offline files, or remove them independently of your library. Local features keep study content on this device. With Codex selected, **Generate draft** and **Send to AI** share the previewed excerpts or scan with OpenAI. External references open only when followed. Neither a browser profile nor a backup is an encrypted vault.
- Backups include original books and saved work. [Format 9](docs/archive-design.md#format-9) preserves reference entries and their separate recovery history, ordered citations, branching IDs, related flashcards and structure note visibility. Earlier backup formats remain readable. Deleted passages remain in full backups until cleared from **Settings → Backups → Note history → Deleted reference entries**. Clearing a recovery copy leaves earlier backup files unchanged. Use trusted backups, keep several generations private and verify them before changing browsers or devices.
- The study techniques have research support. This combination of features has not been tested for learning outcomes. Review estimates are model predictions and depend on honest grading.

## Format limits

- Import up to 100 unlocked PDFs and EPUBs at once, up to 256 MiB per book. The selection limit is 1 GiB on browsers with native file storage and 256 MiB when the browser needs to buffer all files. EPUB content is reconstructed from a safe subset. Complex publisher layouts, multimedia and scripts may be omitted. A text layer is required for ordinary text selection. For scanned pages, [recognize a printed English passage](docs/ocr.md), check its transcription and create a reference entry, main note or flashcard.
- Markdown import uses file stems as titles, skips duplicate titles, and resolves simple `[[Title]]` links. It does not import an entire vault’s plug-ins, folders or attachments. Unzip exported Markdown before reimporting. A .lumen backup preserves the full study data.
- Exchange plain-text questions and answers with Anki, or preview a trusted .apkg of up to 16 MiB and 10,000 card rows. Supported stock English Basic variants and simple Cloze cards start with fresh schedules. Media-dependent cards, custom templates and scheduling history are excluded. Read the [compatibility notes](docs/anki.md) before transferring a deck.
- The example guides are short original teaching texts. Their reading percentages and relative note ages simulate a populated desk and can be removed from Settings.

## Project records

[Plan](PLAN.md) · [Implementation checklist](CHECKLIST.md) · [Third-party notices](THIRD-PARTY.txt)
