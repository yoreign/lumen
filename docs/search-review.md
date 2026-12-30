# Workspace search review

I evaluated the palette’s action and ranking code from the working tree at `cf54b02` in Node with synthetic records, a synchronous memo callback and stub navigation. The only local palette change at inspection was the highlight citation handoff. Keyboard and accessibility observations come from source review. No browser or personal library was involved.

## Findings in priority order

1. **High · Enter can open the wrong workspace.** In an empty library, “atlas” selected Discover, “notes” selected Note history, “flashcards” found nothing and “review” selected Daily review plan. The visible names in `src/navigation/Jump.tsx:19–32` and palette actions in `src/navigation/Commands.tsx:171–268` diverge. “Explain a connection” also starts at the first stored note even when another note is open.
2. **High · A valid match can be unreachable.** With 101 note bodies containing “review”, all 100 results were notes. The board draft, author, card answer and Start review action disappeared. Exact titles still worked. One body tier fills in insertion order before the final cut (`src/search.ts:5–14`, `Commands.tsx:105–169,258–267`). A diagram cue, shelf and evidence memo each returned zero when they were the only matching field. Local card search already checks the cue, citation and linked note title (`src/recall/Flashcards.tsx:157–166`).
3. **High · Two distinct targets have identical labels.** The same highlight on pages 12 and 53 produced two rows with identical labels and details. The source callbacks pointed to different pages. With focus on the input, arrow keys change CSS without announcing the active row (`Commands.tsx:272–297,352–377`). Separate local Enter handlers also lack composition guards in Notes (502–513), Flashcards (418–428) and BoardDialogs (92–94).
4. **Medium · Typing repeats large scans.** Seven prefixes of “minimum” across 2,500 notes and 20,000 cards joined 78,068,235 characters from 12,657,780 body and answer characters. I counted joined string lengths. Heap use remains unmeasured. First-pass rare prefixes took 35–69 ms under shared load, excluding rendering.

## One keyboard protocol

Use **Ctrl/⌘ K → words → ↑/↓ → Enter**. Match visible workspace names exactly. Allow an optional `note:`, `card:`, `book:`, `highlight:`, `board:` or `>` action scope. For instance, `book:patel gyre` should match the author Patel and a title containing Gyre. Keep Ctrl/⌘ Enter for the existing explicit book scan. Preserve typing, including J/K and IME composition.

Rank exact titles first, then phrases, then all words across fields. Rotate among result types within a tier. Announce label, type, page or section and position. Use the open note ID for connection actions. Cache sort order and draft summaries per snapshot. Check fields separately and cancel superseded long-text scans. Keep the selected ID stable as results arrive.

Extend `navigation.pw.ts` and `scale-notes.pw.ts` with the cases above, including immediate Enter after typing and refining a crowded query into a previously hidden exact hit.
