# The single-file trial

Download **Lumen-trial.html** and open the saved file in desktop Firefox or another browser that permits local HTML. It contains the interface, the example library, fonts, illustrations and reading tools. It needs JavaScript, workers, WebAssembly and support for compressed streams. A document viewer or a browser that blocks local HTML can prevent it from starting. In that case use the [portable edition](portable.md).

## Try a full study session

The trial opens in **Moonlight**. To try another theme, use **Backup options → Appearance** or press **Ctrl+K** or **⌘K** and search for **Day**, **Night**, **Moonlight** or **System**.

1. On the Study guide, choose **Read the passage → See linked note → Add sample map**. Reading the sample keeps your regular page in the book.
2. On _Fluency and familiarity_, press **L** to see the backlink. Press **F**, explain the connection from memory and compare the two notes. Keep your answer as a **Main note**.
3. Press **W** for Studio. Write from the map. **Save synthesis** lets you keep the argument in a linked note and put a shorter answer on a card.
4. Choose **Open source map → Practice** to rehearse the cards without rescheduling them. The [ten-minute guide](try-lumen.md) gives prompts for each step.

## Practice with one note

1. In the Study guide, choose an idea. Press **1** for an ungraded practice card at your Desk.
2. Return with **G T**. Press **2** for Atlas and **Q** to recall its neighbors.
3. Return with **G T**. Press **3** for Flow. Read the idea, hide it, explain it, then check and revise your answer. Press **U** outside the editor to look for a second idea.
4. Return with **G T**. Press **4** for Studio. Look at the evidence on the board and write a short answer.

**The trial library lasts for this page only.** Every reload or fresh opening starts over. Use the navigation inside Lumen to switch modes. Even if a note, card or board says it is saved, the temporary library disappears when this page closes or reloads. The trial keeps the library, drafts, settings and installed-app storage separate. The browser may still keep a record of local file names or recent downloads.

## Keep your work

- Use **New** to finish notes, cards, margin notes, book recall and paired Flow drafts. Check the draft count before exporting. Use **Backup options → Export backup**. Wait for the download to finish. The unencrypted file can contain your books, saved work and note history. Keep it private.
- Choose **Verify backup → Choose backup**, select the downloaded file and use **Compare with library** before closing the trial. If it differs, check whether you changed anything after downloading it. Even an exact match excludes unfinished drafts.
- For regular study, open the portable app at a consistent address. Restore the backup in a new library under **Settings → Restore backup**. **This replaces the entire destination library.** Export any existing work before doing so. To bring over just a few notes, use [Markdown transfer](markdown.md) instead. The trial backup also includes any examples you kept.
- Keep large libraries in the portable edition. The temporary trial uses memory for its app files, books and data. Available memory varies by browser. A crash or unexpected reload can lose everything since your last export.

## Reproduce the checks

Build with `npm run trial`. Run `LUMEN_BROWSER=firefox node tests/trial.mjs` or choose `webkit` or `chromium` in a local Playwright environment. The test copies the trial into a temporary directory and exercises the file directly. It checks rendered study materials, scheduled recall, an Anki import, a new illustrated EPUB, English OCR on a scanned PDF, exported bytes, reload, restore, network requests and isolation from browser storage. The trial contains its own software notices, available from **Backup options**.

To also test the move to a permanent copy, build the portable app with `npm run build` and run `LUMEN_BROWSER=firefox node tests/trial.mjs release/Lumen-trial.html dist`. The extra check starts a temporary server on the loopback interface. The exercise makes a card from the scan, then exports the session with its 12 supported Anki cards, illustrated EPUB, both PDFs, reference note and grade. It restores the download in a fresh browser context, reloads, exports and compares every byte. It then finds the new card and follows its citation back to the third page of the scanned PDF. It leaves any existing learner profile untouched.

Run `LUMEN_BROWSER=firefox node tests/trial-journey.mjs` on a built trial to exercise the printed guide and the local model. It covers a paired explanation, saving a study card alongside a synthesis, ungraded practice, placing and linking an idea, the local worker and fallback, exporting, resetting and restoring. Use `webkit` for a second engine.

## How it stays separate

The trial unpacks its interface, document libraries and workers in memory. A content security policy blocks external connections. The app uses a separate in-memory IndexedDB implementation and temporary maps for its storage and navigation. The trial retains topic names, passage text and review selections in the page and uses opaque references in browser history. Browser extensions, the operating system, a browser restoring a running page and the local downloads you keep are outside this isolation. For sensitive material, use a private device and protect exported files.
