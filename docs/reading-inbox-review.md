# A reading inbox worth testing

Source review of `0ab5e1b`. The proposed trial has yet to run.

**Try a Highlights view in Library.** After marking six papers, a learner wants to find passages still missing a note or card. [Notebooks](book-notebook.md) organize one book at a time. [Flow](../src/FlowMaterial.tsx) offers recall from any highlight. [Studio](../src/studio/BoardDialogs.tsx) filters highlights against the chosen board. None identifies uncited passages across a shelf.

## Smallest useful trial

1. Choose **Highlights** (**H**) beside the Library result count. Include all filtered books, even on later pages. Default to **No note or card**. Keep **All highlights** available. Sort by current book order, page or section, then text position. Highlights have no timestamps.
2. Show one full quote, book title, location and any matching Studio board. **J/K** moves between passages. **Enter** checks the source. **N** opens the existing note editor for an explanation and a `[[link]]`. **C** creates a cited card draft. **P** pins evidence to Studio. Provide visible buttons on phones.
3. Keep the list behind the editor. Ordinary edits appear in memory before [storage](../src/store.ts) commits. Hold the selected row until the citation is saved, then advance. A canceled edit, unsaved draft, detached source or failed write leaves the passage available. Preserve every highlight and the review schedule.

Remember the selected ID with [Library’s in-memory filters](../src/library/LibraryView.tsx) for Back. [The shell](../src/main.tsx) captures **N** globally and treats Library source jumps as reading. Scope **N** and Library’s book pin key **P** to the active passage. Request citation preview explicitly to preserve reading progress.

## Which passages have a citation?

- Index live note and card sources independently. A card can cite one passage and link to a note citing another. Include buried and suspended cards. Exclude drafts, history, unfinished Flow sessions and board pins. Saved reflections and [Studio’s published source notes](../src/studio/model.ts) count even if a source note has an empty body. Citation status says nothing about mastery.
- Follow [bookLog](../src/reader/bookLog.ts) when converting a [highlight](../src/types.ts) to a source. Strip `id` and `color`, preserve location fields and set `highlightId` from the mark’s own ID. Reader highlight actions and both Flow and Studio pickers currently drop optional `fraction`. Preserve it, including zero, as a scroll hint.
- Match a live `highlightId` only with consistent book ID, one-based page or section, whole quote and available offsets. Reselecting text can omit the ID. Recreating a highlight changes it. For absent or deleted IDs require a unique match on book ID, page, both valid raw offsets and the whole quote with whitespace collapsed. Leave ambiguous cases visible.
- [Selection offsets](../src/reader/text.ts) count raw DOM characters. Never calculate the end from the normalized quote. Reader navigation can fall back to the first matching prefix. Studio’s `samePassage` ignores the end and ID. Avoid both shortcuts here. A page note, OCR crop or bookmark alone cannot identify an occurrence.

**Avoid new storage or backup fields.** Build lookup maps on demand without reopening books or rescanning the library per row. Removing the last citation brings a passage back.

## Decision test

Compare against today’s notebooks on the same PDF and EPUB shelf. Find two uncited passages, pin both, link one idea and make one question. Record time, book switches and missed passages. Test repeated sentences, stale IDs, missing offsets, interrupted writes and backup restore. Keep the view if it reduces searching without hiding uncertain matches or displacing reading positions.
