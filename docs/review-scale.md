# Notes and Atlas at scale

The highest-value check is whether a reader can jump straight to a heavily cited idea. Searching for its exact title should open that note even when thousands of newer notes mention it. The surrounding list and graph should still be easy to navigate.

## Quick regression checks

Run `npx playwright test scale-notes.pw` from the project root. The three tests use disposable browser contexts.

- Import 101 notes linking to one older note. Find the original by title using both Ctrl+K and local search. Check its backlink count. At 390 × 844, go to the second page, open a note, return to that page and search again.
- Start with no examples. Create a note and branch in Atlas. Use J to select the other idea and Enter to open it. The branch editor must stay closed.
- In compact Notes view, open a note, press / and type another title. The list should reappear with focus in the search box. Enter should show the intended note.

## Larger manual checks

Use a disposable browser profile for each collection. In that profile, remove the starter examples in Settings, then choose **Import or export Markdown** in Notes. Give each file a distinct modification date with the oldest file first. This puts the first imported note near the end of the date-sorted list.

| Collection | What to try | What to verify |
| --- | --- | --- |
| 184 unlinked notes | Open Atlas. Press J and K, find a distant title, link two notes and press Q. | Selection can leave an isolated note. The new link appears in map recall. |
| 2,000 notes in a chain | Name files `Field 00000.md` through `Field 01999.md`. In each file link to the next title using `[[Field 00001]]` and so on. | An interior note has one forward link and one backlink. Find path from the first to the last should report 1,999 steps. Follow an intermediate step and reopen its note. |
| 2,000 notes around a hub | Keep `Field 00000.md` as the hub. Put `[[Field 00000]]` in each of the 1,999 remaining files. Search for that exact title. Open Atlas, change the branch page and switch to Network. | The hub ranks first. Branch pages share only the center. Search for `Field 01999` and trace the path to `Field 00017` through the hub. |

## What was measured

The browser checks compared isolated production builds `23b0396` and `b2c6e59` in Chromium, with one worker and synthetic Markdown. The initial hub import mounted 2,000 note rows and over 30,000 page elements. The revised view mounted 100 rows and about 1,460 elements. Atlas displayed 17 nodes per full hub page. Network fit used a canvas, and searching for the last note mounted 18 interactive labels at 1366 × 850. The second branch page held the same titles at 390 × 844. These counts describe this fixture and viewport. Browser timings on a shared machine vary substantially.

The disk-backed chain opened at page 20 of 20. An interior note showed a forward link, a backlink and suggestions. The 1,999-step path used 67 pages of at most 30 notes. Following a step, choosing **Isolate**, pressing J then Enter and reloading reopened the chosen note. Allow time for large file selections. The 2,000-file preview took about 31 seconds in one heavily loaded run, including Playwright transfer time.

The 10,000-note check called the parser and graph functions directly in Node. Five batches of 2,000 produced 9,999 chain links. A 2,001-file batch was rejected, and a repeat import skipped both duplicate titles. The full chain path contained 10,000 notes in order. All automatic positions were distinct, and a manually assigned position survived layout. A second collection linked 9,999 notes to one hub. Across 625 pages each direct neighbor appeared exactly once. These checks do not establish browser performance for a 10,000-note library.
