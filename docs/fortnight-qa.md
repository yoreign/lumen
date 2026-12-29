# Verifying the two-week comparison

Run `npx playwright test fortnight.pw.ts` from the project root. Both checks use disposable browser contexts. Playwright moves the clock, while the app selects the actual readings and methods. All answers and ratings go through the study controls. The test downloads the Markdown file and reads it from disk.

## What the clock tests

One check leaves a waiting screen open. A minute before the deadline the check is unavailable. The clock advances past the deadline and the next sidebar refresh. **Start check** and a single reminder should appear without navigation.

The longer check covers 1–14 June 2026 in UTC. It revisits the first reading one millisecond before the deadline and opens its check at exactly 48 hours. The other delays vary deliberately. Delay runs from **Finish studying** to **Start check**. Breaks count toward elapsed study time.

| Reading | Finished studying | Opened check  | Expected delay |
| ------- | ----------------- | ------------- | -------------- |
| 1       | Jun 1, 08:09      | Jun 3, 08:09  | 48 h 00 min    |
| 2       | Jun 2, 08:11      | Jun 5, 12:00  | 75 h 49 min    |
| 3       | Jun 3, 10:06      | Jun 5, 11:00  | 48 h 54 min    |
| 4       | Jun 4, 07:41      | Jun 7, 09:00  | 73 h 19 min    |
| 5       | Jun 8, 08:13      | Jun 10, 09:00 | 48 h 47 min    |
| 6       | Jun 9, 08:08      | Jun 12, 12:00 | 75 h 52 min    |
| 7       | Jun 10, 10:10     | Jun 12, 11:00 | 48 h 50 min    |
| 8       | Jun 11, 07:17     | Jun 14, 09:00 | 73 h 43 min    |

Each week uses Desk, Atlas, Flow and Studio once. Week two reverses the first order. No reading repeats. Checks 3 and 7 deliberately start ahead of an older due check. Returning from Desk should select the unfinished check, preserve the partial answer and leave both reminders visible until one result is saved.

## What to inspect

- **Keyboard and recovery.** Use G P to open the comparison. Try continuing with whitespace, leave a partial answer, reload, and come back. Escape first leaves the field, then the exercise. Tab to **I don’t recall** and press Enter. Focus should return to that answer so Ctrl+Enter can continue. An incomplete self-check should focus its first unrated item.
- **Information shown.** Atlas keeps one idea visible while hiding the other idea and the link. Desk, Flow and Studio hide the study notes during practice. Studio feedback honors the supporting note selection. The delayed problem appears only after recall. The key appears only after a solution or an explicit skip. First attempts are then read-only.
- **Results.** Check all four ratings per reading, the actual delay and the markers for familiarity or extra exposure. A partial self-check must stay out of the download. The final file should include eight readings in assignment order, all 32 first attempts, ratings, reference examples, problem statements, checked answers and any final corrections.
- **Exit.** Settings should show unchanged counts for books, notes, cards and reviews when no work is copied to the library. Canceling deletion should retain the results. Confirming deletion in the disposable profile should return to the start screen, including after reload.

## Chromium results

The production build ran in a disposable profile on Chromium 156 with Playwright 1.66.1. The full pass finished eight readings and eight checks. The early download contained one completed check while another was partly graded. The final download preserved 32 first attempts across the eight readings, including the multiline and skipped answers. Book, note, card and review counts were unchanged. Canceling deletion preserved the eight results. Confirming it and reloading returned to the start screen.

One keyboard defect surfaced in the original build. Choosing **I don’t recall** removed the focused button and left focus on the document, so Ctrl+Enter stopped advancing. After the fix, the response field regained focus and the shortcut moved forward one stage. The live timer check repeats that sequence.

These are workflow checks with scripted responses. They provide no estimate of learning gains or of which method will suit a reader.
