# Studying with flashcards

## From source to question

Pick one thing to recall. Write a question on **Front** that will still make sense tomorrow, then put the answer on **Back**. Choose or type a **Deck** name.

| Start here           | What to do                                                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Reader](reading.md) | Select a passage and press **C**. The quotation fills the back. Saving keeps a link to the exact reference entry.                                         |
| Reference entry      | Choose **Create flashcard**. When both are available, use **My comment** or **Source quote** to choose the answer.                                        |
| Fleeting note        | Choose **Create flashcard**. The thought fills the back and the flashcard links to the fleeting note. You can still develop a main note later.            |
| Main note            | Select a sentence first or start from the whole note. Press **C** or choose **Create flashcard**. If the note has citations, choose what to recall below. |
| Flashcards           | Press **A** or choose **Create flashcard** to start from scratch.                                                                                         |

**Use for this flashcard** lets you choose **Selected text**, **Whole main note** or a numbered passage. The first two link only to the main note. Choosing a passage adds its own book citation. For example, choose source 2 to test the second passage without bringing in source 1. A whole note can fill in its saved recall question. Changing the choice later leaves your writing in place. **Edited answer** restores the last answer you wrote before switching between a comment and a quotation.

Select part of either side and choose **Hide selection** for a fill-in-the-blank question. **Undo blank** reverses it. Press **Ctrl/⌘ + Enter** or choose **Save flashcard**. **Esc** keeps an unfinished edit in this tab under **New → Resume flashcard**. **Cancel** discards it.

From the save message, **Practice** rehearses this flashcard without changing the schedule. Until you reload, **G O** reopens the last new note or starts practice on the last new flashcard. If you started from the Inbox, choose **Remove flag** or **File fleeting note** when you’re done with the source. Leaving it in the Inbox lets you return to it later.

## Get help with wording

In **Settings → General → AI assistance**, choose an **AI connector** once. [Codex with ChatGPT](models.md#codex-with-chatgpt) uses the local server launched with `node serve.mjs --codex`. The browser model works on supported devices. Choose **Off** to hide AI actions.

1. Open **Draft with AI** or **Improve with AI** on a saved flashcard. A blank side is selected automatically. When both sides have text, choose which side to replace. Set a **Recall goal** if you like.
2. Check the source. When there’s a passage and a comment, **Draft from** chooses one. To use part of the text, choose **Use a shorter excerpt**, highlight the words you want and choose **Use highlighted text**. You can skip this and the extra instructions.
3. Choose **Generate draft**. With Codex selected, this sends the previewed text to OpenAI. You can include a question you’ve written when asking for the back. Check the preview before sending.
4. Read the draft. Choose **Apply to front**, **Apply to back** or **Apply both sides** to put it in the editor. **Back to editor** leaves your original wording intact. You can still edit or **Undo changes** before you **Save flashcard**. An existing flashcard keeps its schedule.

**Quick templates** work offline without AI. Choose **Next** or press **Ctrl/⌘ + .** to try another format. Choose **Use template** or press **Ctrl/⌘ + Shift + .** to apply it. **Use front** turns a term or question from your source into a prompt and keeps any answer you wrote.

## Keep a flashcard in sync with a note

**Linked note** and the source passage are independent. Choose **None** to remove the note link or **Unlink source** to remove the passage. Both leave the wording intact. With more than 100 notes, type part of the title and press **Enter** to choose the first match. Search for a linked title in **Browse flashcards**.

Changing a note leaves saved flashcards as written. For a plain text flashcard, open **Edit → Compare with linked note**. **Use question** updates the front. **Use answer** copies the current note text or its quotation if the note has no text. Undo either side separately. **Save flashcard** keeps the citation, flags and review history. Use manual editing for images, blanks and equations.

After revealing an answer, **Compare note** or **E** can open the comparison if both sides match a [recent note version](history.md) and the answer has changed. The check can miss paraphrases and older versions. Editing the answer restarts this attempt. To set it aside without grading, press **B** during a scheduled review.

## Practice equations

Select a formula on either side of a flashcard, then choose **Equation** or press **Alt + =**. With no selection, this inserts a selected `x^2` example you can replace. The preview updates as you write. For example, use `Differentiate \(x^2\)` on the front and `\[\frac{d}{dx}x^2 = 2x\]` on the back. **T** lets you type a formula during review. Reveal it alongside the answer, then grade yourself as usual.

Equations work in Markdown notes too. The [equation guide](math.md) covers supported syntax, literal code, offline use and rendering limits.

## Study an image or diagram

In **Connections**, choose **Diagram flashcard**. Hide the center, a branch or a described relationship. Choose **Show answer**, then **Open flashcard editor**. If the linked main note cites several passages, **Flashcard source** starts at **Main note only**. Choose a passage to attach it. With one citation, use **Unlink source** to leave it out. The saved diagram is a snapshot.

Choose **Add image** below the front, paste an image into the editor, or start with a crop from a PDF. A flashcard can hold one PNG, JPEG or WebP image. The input limit is 32 MiB and 40 megapixels. Lumen makes a local study copy up to 2,048 pixels on its longest side. Keep the original separately if you need full resolution.

1. Write the question on the front and the answer on the back. Both are required. You can leave the whole image visible for identification questions.
2. To hide a label, drag a rectangle around it. Tapping places a box you can move by dragging. Pull the corner dot to resize. Add up to 40 masks. All uncover together, so put unrelated questions on separate flashcards.
3. With a keyboard, choose **Add mask**, then move it with the arrow keys. **Shift + arrow** resizes it. **Tab** moves between masks. **Delete** removes the selected mask. With a mask selected, **Ctrl/⌘ + Z** undoes the last mask edit. The curved arrow does the same.
4. Use **Preview** to check that each label is fully covered. Choose **Enlarge image** to inspect small print. In Preview you can drag or scroll to pan, then choose **Edit masks** to keep working in the enlarged view.
5. For a masked image, use **Clues before reveal** to describe what is visible to someone using a screen reader. Leave out the hidden labels. The optional **Image description** becomes available when you reveal the answer. With no masks it is available immediately.

Find these flashcards in **Browse flashcards → Filter by status → With images** or search the description. During review or practice, press **I** to enlarge the image or fit it back into the flashcard. Reveal as usual and check the uncovered labels against your answer. Editing the image or masks during a review starts a fresh attempt at that prompt.

## Review and practice

Start a scheduled review from Desk with **Space**. On Flashcards choose **Review now** for the current selection, or **Review** on an individual deck. To use the keyboard, press **/**, type a search, press **Enter** to focus a result, then press **R** to study the matching flashcards. Press **T** to type your answer from memory, **Enter** to reveal and **Shift + Enter** for a new line. Typing mode stays on between flashcards. Press **Esc** while typing to switch back to mental recall.

After revealing a text flashcard, **Check recall with AI** can compare your typed attempt with the answer. **Check this flashcard** checks the wording. Review the input before sending. You choose the grade.

After [Flow](flow.md), **Practice reflection** rehearses the new reflection’s flashcards. If none are available, **Practice source** uses the original note’s flashcards.

For spelling or exact terms, press **T** again after revealing a short typed answer, or choose **Compare text**. Dashed underlines mark differences in your attempt. Solid underlines mark differences in the saved answer. You judge the meaning and choose the grade. While the button has focus, **Enter** and **Space** toggle it and **1–4** grade the flashcard. The comparison stays on for this pass until you toggle it off. Lumen keeps your attempt and this setting out of your saved library.

Both answers must be one line of plain text, limited to 80 visible characters and 256 UTF-16 code units per line. Case, accents and spaces count. A letter with a separate combining accent matches the same accented letter entered as one character. Delimited equations, longer answers and browsers without Unicode grapheme support keep the usual display.

| Key            | Action                                                                |
| -------------- | --------------------------------------------------------------------- |
| Space or Enter | Reveal the answer. After revealing, grade it Good.                    |
| 1              | Again. You missed a key detail or needed help.                        |
| 2              | Hard. You answered correctly with substantial effort.                 |
| 3              | Good. You answered correctly with normal effort.                      |
| 4              | Easy. You answered correctly right away.                              |
| F              | Toggle a flag for later attention.                                    |
| I              | Enlarge an image or fit it back into the flashcard.                   |
| E              | Edit the flashcard.                                                   |
| B              | Bury until the next local midnight. In practice, skip this flashcard. |
| Z              | Undo the most recent grade, burial or skip in the current pass.       |
| Esc            | End the session. Completed scheduled reviews stay saved.              |

Scheduled review starts with due flashcards. A learning step can return as soon as it comes due, even during the same session. For example, rating a new flashcard **Again** can bring it back after one minute. [How scheduling works](science.md) explains these intervals.

Choose **Practice** to rehearse without changing the schedule. When nothing in the daily plan is due, **R** starts practice. **Practice misses** retries each flashcard you rated **Again** during the pass, even if you recalled it later. Buried and suspended flashcards stay out. Press **Z** on the summary to undo the last burial.

After revealing, follow a linked note or book. Browser **Back** returns to your answer and undo history. A reload, sync, edit or new day can reset the pass. Completed scheduled grades stay saved. **Done** and **Esc** return to your previous list and filters.

Use **J** and **K** to move through decks or questions. **Enter** opens a deck or expands a flashcard. **E** edits it. Press **/** to search prompts, answers, decks, linked titles, quotations, image clues and descriptions. To return a suspended flashcard to practice and review, choose **Browse flashcards → Filter by status → Suspended**, expand it and select **Resume**.

## Set a daily pace

On Desk, press **D** or open **Daily review**. The default is **20 new flashcards a day** across all decks. Choose **Pause** to keep only scheduled reviews and learning steps, set a limit from 0 to 999 or choose **All**. Select **Save plan**.

- Only the first scheduled grade for a new flashcard uses a slot. Undoing that grade gives it back. Slots reset at local midnight.
- **Space** or **R** on Desk starts with scheduled reviews, then your unseen flashcards, then new examples. **Review mine** leaves new examples for later. **Review mine + scheduled** and **Review scheduled** include examples due again.
- For extra flashcards **in reserve**, choose **All due**, **Review extra flashcard** or **Include new flashcards beyond today’s limit** in Short review. Those grades count. Your daily limit stays the same.
- Check Desk for the next review time. [Insights](insights.md) shows upcoming due dates and questions you missed.

## Fit a review into a short break

On Flashcards choose **Short review** or press **S**. Set a maximum of **5**, **10** or **20** flashcards with the arrow keys. Press **Tab** to choose a **New flashcard limit** and, when available, a deck. Choose **Start** or press **Enter**. **Esc** closes the panel.

- **None** excludes new flashcards. Due learning steps come first, then scheduled reviews. With one review due and a limit of two new flashcards, a five-question batch shows three.
- **Browse flashcards** uses your deck, status and search filters. Try **Flagged** or **Missed today**. Choose **Practice** to retry before the next due time.
- **Next** checks what’s due again with the same limits. **Done** stops. Short reviews use the regular schedule.

## Move flashcards between Lumen and Anki

For a complete copy, use [Settings → Backups → Export backup](backup.md). Flashcard transfer carries prompts, answers and deck names. It leaves out note links, source passages, scheduling data, grades, flags, tags and media.

### Import an Anki deck

1. In Anki, export one trusted deck as **Anki Deck Package (.apkg)**. Turn off media and scheduling to keep the file small. Keep your original deck.
2. In **Flashcards**, open **Import or export flashcards** beside **Create flashcard**. Select **Choose file** and open the package. The reader works locally. Close the panel or press **Esc** to cancel.
3. Check the source count, skipped reasons and duplicates. Use the arrows to page through previews. Each row shows the beginning of both sides and the deck name. Exact matches within the file or your library are skipped. Comparison includes the deck, prompt and answer.
4. Choose **Import** to add the ready flashcards as new. Existing notes, flashcards, grades and schedules stay untouched. Nested decks keep names such as `Biology::Cells`.

Lumen recognizes standard English Basic, reverse, optional reverse, typed-answer and simple Cloze layouts. Use **T** during review to type from memory.

Packages must fit within 16 MiB and 10,000 flashcards. The importer may skip flashcards requiring media, custom templates or complex formatting. Check the [compatibility notes](anki.md) for details and recovery options. A full Anki collection (.colpkg) needs to be exported as individual decks first.

### Import plain text

1. In Anki, export **Notes in Plain Text** with a tab separator. Use two-field notes such as Basic. Turn off HTML and media references. Include the deck column to keep deck names.
2. In Lumen, open **Flashcards** and choose **Import or export flashcards**. Select **Choose file** and open your UTF-8 `.txt` or `.tsv` file.
3. Check the preview. If any rows lack a deck, choose a name for them. Confirm the flashcard count and choose **Import**. Each added flashcard starts as new. Your daily plan determines how many are introduced today.

For a custom file, write the front and back on one line with a tab between them. To include individual deck names, start with a header containing `Front`, `Back` and `Deck`, separated by tabs. The following sample uses literal tabs.

```text
Front	Back	Deck
Which planet is largest?	Jupiter	Astronomy
What is a light-year?	The distance light travels in a year.	Astronomy
```

- Enclose fields that contain a tab, line break or leading `#` in double quotes. Double any quote inside a quoted field. Blank lines and lines starting with `#` outside quotes are skipped or read as [Anki file headers](https://docs.ankiweb.net/manual/importing/text-files#file-headers).
- Import uses the first two text fields or named Front and Back columns. Anki headers can also specify a deck column or a default deck. Anki GUID, note type and tags columns are excluded when declared. Other fields are ignored.
- A duplicate has exactly the same deck, front and back after trimming surrounding whitespace. Comparison is case-sensitive. Repeated rows within a file and flashcards already in your library are skipped. A different answer creates a separate flashcard.
- Every data row needs both a front and a back. Fix reported errors and choose the file again. Import adds flashcards only after confirmation.
- Split large decks into files of at most 16 MiB and 50,000 flashcards each. Use at most 512 columns and deck names up to 512 characters long. The text importer takes literal front and back fields. Use the package importer to convert supported reverse and cloze flashcards.

### Export plain text

1. On **Flashcards**, choose **Decks** for the whole library or use **Browse flashcards** to filter by deck, status or search. Export includes every matching row across pages.
2. Open **Import or export flashcards** and check the count on **Export**. Save `Lumen-cards.txt`. Use a text editor to inspect the file. Spreadsheet apps may interpret formulas in flashcard text.
3. In Anki, import the file with the Basic note type. Check the tab separator, plain-text setting, Front, Back and Deck columns, and duplicate policy before confirming.
