# The single-file trial

Download **Lumen-trial.html** and open the saved file in desktop Firefox or another browser that permits local HTML. It contains the interface, the example library, fonts, illustrations and reading tools. It needs JavaScript, workers, WebAssembly and support for compressed streams. A document viewer or a browser that blocks local HTML can prevent it from starting. In that case use the [portable edition](portable.md).

## Try a full study session

The trial opens in **Moonlight**. To try another theme, use **Backup options → Appearance** or press **Ctrl+K** or **⌘K** and search for **Day**, **Night**, **Moonlight** or **System**. The trial runs offline. To use the optional ChatGPT connection through Codex, start the [local app](local-codex.md).

1. In the Study guide, choose **Read the passage → See linked main note → Add sample structure note**. Reading the sample keeps your regular place in the book.
2. On _Fluency and familiarity_, press **L** to see the backlink. Press **F**, explain the connection from memory and compare the two main notes. Give your explanation a title. Leave **Add to map** checked and choose **Save main note**.
3. Press **W** for Studio. Write from the outline and choose **Save synthesis**. Shorten the review answer and choose **Save main note and flashcard**. The main note keeps your whole draft.
4. Choose **Open source map → Practice** to rehearse the flashcards without changing their due dates. The [ten-minute guide](try-lumen.md) gives prompts for each step.

To try your own passage, select a sentence in the reader and press **Shift+H**. The highlight becomes an entry in the [book’s reference note](book-notebook.md). Choose **Flag for Inbox** to revisit it later or press **M** to add a comment.

## Practice with one main note

1. In the Study guide, choose a **Starting main note**. Press **1** to practice a linked flashcard at your Desk without grading it.
2. Return with **G T**. Press **2** for Connections and **Q** to recall the linked ideas.
3. Return with **G T**. Press **3** for Flow. Read the idea, hide it, explain it, then check and revise your answer. Press **U** outside the editor to look for a second idea.
4. Return with **G T**. Press **4** for Studio. Look at the evidence on the board and write a short answer.

**Closing or reloading the trial clears your library, including saved work.** Use the navigation inside Lumen to switch modes. The trial keeps its library, drafts and settings separate from the installed app. The browser may still keep a record of local file names or recent downloads.

## Keep your work

- Use **New** to finish notes, flashcards, margin comments, book recall and paired Flow drafts. Check the draft count before exporting. Choose **Backup options → Export backup**. Wait for the download to finish. This unencrypted file can contain your books, saved work, recent note history and deleted reference entries. Keep it private.
- Choose **Verify backup → Choose backup**, select the downloaded file and use **Compare with library** before closing the trial. If it differs, check whether you changed anything after downloading it. Even an exact match excludes unfinished drafts.
- For regular study, open the portable app at a consistent address. Restore the backup in a new library under **Settings → Backups → Restore backup**. **This replaces the entire destination library.** Export any existing work before doing so. To bring over just a few notes, use [Markdown transfer](markdown.md) instead. The trial backup also includes any examples you kept.
- Keep large libraries in the portable edition. The temporary trial uses memory for its app files, books and data. Available memory varies by browser. A crash or unexpected reload can lose everything since your last export.

## Reproduce the checks

Build with `npm run trial`. Run `LUMEN_BROWSER=firefox node tests/trial.mjs` or choose `webkit` or `chromium` in a local Playwright environment. The test copies the trial into a temporary directory and exercises the file directly. It checks rendered study materials, scheduled recall, an Anki import, a new illustrated EPUB, English OCR on a scanned PDF, exported bytes, reload, restore, network requests and isolation from browser storage. The trial contains its own software notices, available from **Backup options**.

If a managed browser blocks local HTML, set `LUMEN_TRIAL_ORIGIN=mock` when running `tests/trial.mjs` or `tests/trial-journey.mjs`. Playwright supplies the same file bytes at an isolated HTTP address inside an offline test context. This checks functionality and storage isolation. Direct file opening and opaque-origin behavior still require a browser that permits local files.

To also test the move to a permanent copy, build the portable app with `npm run build` and run `LUMEN_BROWSER=firefox node tests/trial.mjs release/Lumen-trial.html dist`. The extra check starts a temporary server on the loopback interface. The exercise creates a flashcard from the scan, then exports the session with its 12 supported Anki flashcards, illustrated EPUB, both PDFs, reference entries and grade. It restores the download in a fresh browser context, reloads, exports and compares every byte. It then finds the new flashcard and follows its citation back to the third page of the scanned PDF. It leaves any existing learner profile untouched.

Run `LUMEN_BROWSER=firefox node tests/trial-journey.mjs` on a built trial to exercise the printed guide and the local model. It covers a paired explanation, saving a flashcard alongside a synthesis, ungraded practice, placing and linking a main note, the local worker and fallback, exporting, resetting and restoring. Use `webkit` for a second engine.

## How it stays separate

The trial unpacks its interface, document libraries and workers in memory. A content security policy blocks external connections. The app uses a separate in-memory IndexedDB implementation and temporary maps for its storage and navigation. The trial retains topic names, passage text and review selections in the page and uses opaque references in browser history. Browser extensions, the operating system, a browser restoring a running page and the local downloads you keep are outside this isolation. For sensitive material, use a private device and protect exported files.
