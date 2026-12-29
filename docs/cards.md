# Studying with flashcards

## From source to question

Select text in a book and press **C** to make a card. The selected passage fills the back and the source travels with the card. You can also press **A** on the Flashcards page or make a card from a note. The deck field accepts an existing name or a new one.

Write a question with a clear answer. To make a fill-in-the-blank card, select part of a sentence on the front or back, then choose **Hide selection**. Check the result and use **Undo blank** if needed. This produces a regular front and back that you can edit freely. **Ctrl/⌘ + Enter** saves the card. Edit a card later to change its text, deck or linked note while keeping its schedule. **Esc** keeps an unfinished draft in this tab. Choose **New → Resume card** to continue. **Cancel** discards the draft.

## Practice equations

Select a formula on either side of a card, then choose **Equation** or press **Alt + =**. With no selection, this inserts a selected `x^2` example you can replace. The preview updates as you write. For example, use `Differentiate \(x^2\)` on the front and `\[\frac{d}{dx}x^2 = 2x\]` on the back. **T** lets you type a formula during review. Reveal it alongside the answer, then grade yourself as usual.

Equations work in Markdown notes too. The [equation guide](math.md) covers supported syntax, literal code, offline use and rendering limits.

## Study an image or diagram

Choose **Add image** below the front, paste an image into the editor, or start with a crop from a PDF. A card can hold one PNG, JPEG or WebP image. The input limit is 32 MiB and 40 megapixels. Lumen makes a local study copy up to 2,048 pixels on its longest side. Keep the original separately if you need full resolution.

1. Write the question on the front and the answer on the back. Both are required. You can leave the whole image visible for identification questions.
2. To hide a label, drag a rectangle around it. Tapping places a box you can move by dragging. Pull the corner dot to resize. Add up to 40 masks. All uncover together, so put unrelated questions on separate cards.
3. With a keyboard, choose **Add mask**, then move it with the arrow keys. **Shift + arrow** resizes it. **Tab** moves between masks. **Delete** removes the selected mask. With a mask selected, **Ctrl/⌘ + Z** undoes the last mask edit. The curved arrow does the same.
4. Use **Preview** to check that each label is fully covered. Choose **Enlarge image** to inspect small print. In Preview you can drag or scroll to pan, then choose **Edit masks** to keep working in the enlarged view.
5. Add an optional image description for screen readers. For a masked image, include enough context in the question to answer without seeing the drawing. The description becomes available when you reveal the answer. With no masks it is available immediately.

Find these cards in **Cards → With images** or search the description. During review or practice, press **I** to enlarge the image or fit it back into the card. Reveal as usual and check the uncovered labels against your answer. Editing the image or masks during a review starts a fresh attempt at that prompt.

## Review and practice

Start a scheduled review from Desk with **Space**. On Flashcards choose **Review now** for the current selection, or **Review** on an individual deck. Press **T** to type your answer from memory, **Enter** to reveal and **Shift + Enter** for a new line. Typing mode stays on between cards. Press **Esc** while typing to switch back to mental recall.

| Key | Action |
| --- | --- |
| Space or Enter | Reveal the answer. After revealing, grade it Good. |
| 1 | Again. You missed a key detail or needed help. |
| 2 | Hard. You answered correctly with substantial effort. |
| 3 | Good. You answered correctly with normal effort. |
| 4 | Easy. You answered correctly right away. |
| F | Toggle a flag for later attention. |
| I | Enlarge an image or fit it back into the card. |
| E | Edit the card. |
| B | Bury until the next local midnight. In practice, skip this card. |
| Z | Undo the most recent grade, burial or skip in the current pass. |
| Esc | End the session. Completed scheduled reviews stay saved. |

A session covers the cards due when you start. The summary offers another review if more cards have become due. Choose **Practice** to rehearse without changing the schedule. **Practice misses** gives you an extra pass over the prompts you graded Again. The [learning science guide](science.md) describes the scheduler and evidence behind these choices.

Use **J** and **K** to move through decks or cards, **Enter** to open one and **/** to search locally. Open a row to edit it or follow a linked note or passage. A suspended card stays out of review and practice. Find it under **Cards → Suspended**, then choose **Resume**. Insights counts scheduled attempts and shows the next due date for each active card. The forecast changes as you review. **Repeated misses** finds cards graded Again at least twice during the last seven local calendar days. This filter is a prompt to inspect the wording. It never changes your schedule or suspends cards automatically.

## Fit a review into a short break

Press **S** on Flashcards or choose **Short review**. Use the arrow keys to set a maximum of **5**, **10** or **20** cards. Press **Tab** to choose a new card limit and a deck. Check the preview, then choose **Start**. To take the default five-card session, press **S** and then **Enter**. **Esc** closes the panel.

- Set **New card limit** to **None** for previously studied cards only. Due learning steps come first, then scheduled reviews. New cards fill any open places up to your limit. For example, a five-card session with one review due and a limit of two new cards will show three cards.
- On the **Cards** tab, the panel uses the deck, status and search filters above it. Choose **Flagged** or **Missed today** to narrow the queue. A missed card must reach its next scheduled time before it can reappear. Use **Practice** to try it sooner. Suspended and buried cards stay out.
- At the end, check how many cards are still due in this selection. Choose **Next** for another batch with the same limits, or **Done** to stop. Each batch checks what is due again, including any learning steps that have come due since you started. Unseen cards count toward the remaining queue even when you exclude them.

These limits are for managing your time. They apply to each batch and leave the regular **Review now** option available. Grades follow the same schedule as a full review.

## Move cards between Lumen and Anki

**For a complete copy of Lumen, use Settings → Export backup.** Card transfer carries prompts, answers and deck names. It leaves out note links, source passages, scheduling data, grades, flags, tags and media.

### Import an Anki deck

1. In Anki, export one trusted deck as **Anki Deck Package (.apkg)**. Turn off media and scheduling to keep the file small. Keep your original deck.
2. In **Flashcards**, open **Import or export cards** beside **Add card**. Select **Choose file** and open the package. The reader works locally. Close the panel or press **Esc** to cancel.
3. Check the source count, skipped reasons and duplicates. Use the arrows to page through previews. Each row shows the beginning of both sides and the deck name. Exact matches within the file or your library are skipped. Comparison includes the deck, prompt and answer.
4. Choose **Import** to add the ready cards as new. Existing notes, cards, grades and schedules stay untouched. Nested decks keep names such as `Biology::Cells`.

Lumen recognizes standard English Basic, reverse, optional reverse, typed-answer and simple Cloze layouts. Reversed cards import only when present in the original deck. In a Cloze card, matching gaps hide together, other answers stay visible and supplied hints appear in brackets. The answer shows the complete sentence and any back extra. Use **T** during review to type from memory.

Packages must fit within 16 MiB and 10,000 cards. A source card that needs images, audio, a custom template or complex formatting may be skipped. Check the [compatibility notes](anki.md) for details and recovery options. A full Anki collection (.colpkg) needs to be exported as individual decks first.

### Import plain text

1. In Anki, export **Notes in Plain Text** with a tab separator. Use two-field notes such as Basic. Turn off HTML and media references. Include the deck column to keep deck names.
2. In Lumen, open **Flashcards** and select the two arrows beside **Add card**. Select **Choose file** and open your UTF-8 `.txt` or `.tsv` file.
3. Check the preview. If any rows lack a deck, choose a name for them. Confirm the card count and choose **Import**. Each added card starts as new and is due immediately.

For a custom file, write the front and back on one line with a tab between them. To include individual deck names, start with a header containing `Front`, `Back` and `Deck`, separated by tabs. The following sample uses literal tabs.

```text
Front	Back	Deck
Which planet is largest?	Jupiter	Astronomy
What is a light-year?	The distance light travels in a year.	Astronomy
```

- Enclose fields that contain a tab, line break or leading `#` in double quotes. Double any quote inside a quoted field. Blank lines and lines starting with `#` outside quotes are skipped or read as [Anki file headers](https://docs.ankiweb.net/importing/text-files.html#file-headers).
- Import uses the first two text fields or named Front and Back columns. Anki headers can also specify a deck column or a default deck. Anki GUID, note type and tags columns are excluded when declared. Other fields are ignored.
- A duplicate has exactly the same deck, front and back after trimming surrounding whitespace. Comparison is case-sensitive. Repeated rows within a file and cards already in your library are skipped. A different answer creates a separate card.
- Every data row needs both a front and a back. Fix reported errors and choose the file again. Import adds cards only after confirmation.
- Split large decks into files of at most 16 MiB and 50,000 cards each. Use at most 512 columns and deck names up to 512 characters long. The text importer takes literal front and back fields. Use the package importer to convert supported reverse and cloze cards.

### Export plain text

1. On **Flashcards**, choose **Decks** for the whole library or use **Cards** to filter by deck, status or search. Export includes every matching row across pages.
2. Open **Import or export cards** and check the count on **Export**. Save `Lumen-cards.txt`. Use a text editor to inspect the file. Spreadsheet apps may interpret formulas in card text.
3. In Anki, import the file with the Basic note type. Check the tab separator, plain-text setting, Front, Back and Deck columns, and duplicate policy before confirming.
