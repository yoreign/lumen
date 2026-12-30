# Studying with flashcards

## From source to question

Select text in a book and press **C** to make a card. The selected passage fills the back and the source travels with the card. You can also press **A** on the Flashcards page or make a card from a note. The deck field accepts an existing name or a new one.

When you start from a note, its text fills the back. If the note has a recall question it fills the front. You can add one in the note editor or save a reflection from Flow. Name the topic in your question so it makes sense outside the book. Changes to the note do not rewrite previously saved cards. **My note** and **Source quote** switch between the two when both are available. **Edited answer** restores the last answer you wrote before switching within this editor. Saving keeps the answer that is currently displayed. **Tab** takes you from Front to Back. **Shift + Tab** returns to the question.

From the save message, **Practice** lets you rehearse that one card without changing any grades or intervals. You can also press **G O** after the message disappears to open the last new note or rehearse the last new card created with the editor on this page. This shortcut resets on reload. After a Flow session, **Practice reflection** uses the new reflection’s cards. If there are none available, **Practice source** uses the original note’s cards.

Use **Linked note** to attach an existing note. In libraries with more than 100 notes, type a few words of the title to narrow the list. **Enter** selects the first match. The picker keeps the current selection visible while you search. Choose **None** to remove the link. You can find the card later by searching for the note’s title on Flashcards.

After correcting a note, edit its saved text card and open **Compare with linked note**. **Use question** replaces only the front. **Use answer** takes the note’s text, or its quoted passage if the note has no text. Keep an intentional paraphrase by leaving that side alone. Each copied side has its own **Undo** while you compare. **Save card** keeps your changes and preserves the card’s deck, direct citation, flags and review history. **Cancel** discards the edit.

If a revealed card matches both sides of one earlier note version and the answer has since changed, **Compare note** or **E** opens the comparison. Use **B** to set the card aside for the day without grading it, or keep the wording when it still serves your purpose. If you already have an unfinished edit, Lumen reopens your draft first. Changing the answer starts a fresh attempt at the same card. The warning depends on [recent note history](history.md). A paraphrase, a question you wrote separately, or a change older than the available history can go undetected.

The comparison uses the selected note as it is now. Changing **Linked note** closes the comparison and leaves both fields as written. Cards with images, recognized blanks or delimited equations keep their usual manual editor.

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
5. For a masked image, use **Clues before reveal** to describe what is visible to someone using a screen reader. Leave out the hidden labels. The optional **Image description** becomes available when you reveal the answer. With no masks it is available immediately.

Find these cards in **Cards → With images** or search the description. During review or practice, press **I** to enlarge the image or fit it back into the card. Reveal as usual and check the uncovered labels against your answer. Editing the image or masks during a review starts a fresh attempt at that prompt.

## Review and practice

Start a scheduled review from Desk with **Space**. On Flashcards choose **Review now** for the current selection, or **Review** on an individual deck. To use the keyboard, press **/**, type a search, press **Enter** to focus a result, then press **R** to study the matching cards. Press **T** to type your answer from memory, **Enter** to reveal and **Shift + Enter** for a new line. Typing mode stays on between cards. Press **Esc** while typing to switch back to mental recall.

For spelling or exact terms, press **T** again after revealing a short typed answer, or choose **Compare text**. Dashed underlines mark differences in your attempt. Solid underlines mark differences in the saved answer. You judge the meaning and choose the grade. While the button has focus, **Enter** and **Space** toggle it and **1–4** grade the card. The comparison stays on for this pass until you toggle it off. Lumen keeps your attempt and this setting out of your saved library.

Both answers must be one line of plain text, limited to 80 visible characters and 256 UTF-16 code units per line. Case, accents and spaces count. A letter with a separate combining accent matches the same accented letter entered as one character. Delimited equations, longer answers and browsers without Unicode grapheme support keep the usual display.

| Key            | Action                                                           |
| -------------- | ---------------------------------------------------------------- |
| Space or Enter | Reveal the answer. After revealing, grade it Good.               |
| 1              | Again. You missed a key detail or needed help.                   |
| 2              | Hard. You answered correctly with substantial effort.            |
| 3              | Good. You answered correctly with normal effort.                 |
| 4              | Easy. You answered correctly right away.                         |
| F              | Toggle a flag for later attention.                               |
| I              | Enlarge an image or fit it back into the card.                   |
| E              | Edit the card.                                                   |
| B              | Bury until the next local midnight. In practice, skip this card. |
| Z              | Undo the most recent grade, burial or skip in the current pass.  |
| Esc            | End the session. Completed scheduled reviews stay saved.         |

A regular session begins with due cards in your selection. After each prompt, any learning steps that have become due can move ahead of the remaining cards. For example, if you grade a new card **Again**, it can return after one minute while you’re studying the same deck. The current question stays in place as you think. When there is nothing ready, the summary appears immediately and offers another review when more cards become due.

Choose **Practice** to rehearse without changing the schedule. When no cards in the selection are due within the daily plan, the main button and **R** start practice. **Practice misses** gives you one more try at each card you rated Again during the pass, even if you recalled it later. Buried and suspended cards stay out. If you buried your only miss, press **Z** on the summary to undo that burial. The [learning science guide](science.md) describes the scheduler and evidence behind these choices.

After revealing a card, follow its linked note or book. Use **Back** in the same tab to return to your answer and undo history. Changing cards, synchronizing a new copy of the library or starting a new day can reset the pass to keep old answers away from changed questions. Reloading starts a fresh pass in the same mode, including practice. Completed scheduled grades are saved. **Done** and **Esc** take you back to the list and filters you started from.

Use **J** and **K** to move through decks or cards. **Enter** opens a deck or expands and collapses a card. Press **E** on a card or one of its actions to edit it. When you close the editor, focus returns to the question. If the edit removes it from the results, focus moves to a nearby card or to Search when no matches remain.

Press **/** to search prompts, answers, deck names, linked note titles, source quotations, image cues and image descriptions. Expand a row to follow a linked note or passage. A suspended card stays out of review and practice. Find it under **Cards → Suspended**, then choose **Resume**. Insights counts scheduled attempts and shows the next due date for each active card. The forecast changes as you review. **Repeated misses** finds cards graded Again at least twice during the last seven local calendar days. This filter is a prompt to inspect the wording. It never changes your schedule or suspends cards automatically.

## Set a daily pace

On Desk, press **D** or open **Daily review**. The default allowance is **20 new cards a day** across all decks. Choose **Pause** for scheduled reviews only, enter a custom limit from 0 to 999, or choose **All**. This is a workload preference. Adjust it to fit the time you have. Every due learning step and scheduled review remains eligible.

When you mix your cards with starter examples, **Space** or **R** on Desk starts with scheduled cards, then your new cards, then untouched new examples. Short reviews use the same order. Desk shows how many new examples are in your plan. Choose **Review mine** to leave those introductions for later. If scheduled cards are due, the button reads **Review mine + scheduled** or **Review scheduled**. Both include examples due for another review.

- A new card uses one slot when you first grade it in a scheduled review. Repeating the card later, burying a card or practicing uses no extra slots. Undoing that first grade gives the slot back. For older review logs, Lumen uses the first recorded grade.
- Slots reset at local midnight. If you have 40 unseen cards and study 8 of them in the morning, the default plan can introduce 12 more that day. Any deck or filtered selection can use those remaining slots.
- Flashcards shows the number of extra unseen cards **in reserve**. To go beyond the daily plan, choose **All due** for the current selection, **Review extra card** on one row or **Include new cards beyond today’s limit** in Short review. These are scheduled grades. The daily setting stays the same.
- A day can include reviews due later. Check Desk for the next time when the current queue is empty. The Insights forecast counts every card’s next due date, including new cards in reserve.

## Fit a review into a short break

Press **S** on Flashcards or choose **Short review**. Use the arrow keys to set a maximum of **5**, **10** or **20** cards. Press **Tab** to choose a new card limit and a deck. Check the preview, then choose **Start**. To take the default five-card session, press **S** and then **Enter**. **Esc** closes the panel.

- Set **New card limit** to **None** for previously studied cards only. Due learning steps come first, then scheduled reviews. New cards fill any open places up to your limit. For example, a five-card session with one review due and a limit of two new cards will show three cards.
- On the **Cards** tab, the panel uses the deck, status and search filters above it. Choose **Flagged** or **Missed today** to narrow the queue. A missed card must reach its next scheduled time before it can reappear. Use **Practice** to try it sooner. Suspended and buried cards stay out.
- At the end, check how many cards are still due in this selection. Choose **Next** for another batch with the same limits, or **Done** to stop. Each batch checks what is due again, including any learning steps that have come due since you started. Unseen cards within the daily plan count toward the remaining queue even when you exclude them. Cards in reserve appear separately.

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
3. Check the preview. If any rows lack a deck, choose a name for them. Confirm the card count and choose **Import**. Each added card starts as new. Your daily plan determines how many are introduced today.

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
