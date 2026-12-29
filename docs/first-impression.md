# First impressions of Lumen 1.1

I compared the example library at 1440 × 960 and 390 × 844 in the release screenshots with the [gallery](../scripts/gallery.html), [study guide](../src/tour/StudyGuide.tsx) and UI code. These are design recommendations from a static review. The checks below are proposed for the next build.

## 1. Atlas · Make the first connections legible

In `Atlas-mobile.png`, an orange line runs behind *Interleaved practice* and *Delays in a system*. Neither belongs to the selected note’s six direct neighbors. In `Mind-map-mobile.png`, only the center title fits in full. The [layout](../src/layout.ts) places first branches 212 pixels either side of center.

Route long phone connections through the gutter and emphasize their endpoints. For the branching view, put the root above two columns of direct neighbors. Keep deeper branches accessible by panning and Fit.

**Check** · Select *Retrieval practice* on a phone. Trace each highlighted endpoint against **Connected notes**. Toggle the detail sheet and check that the root and at least two complete branch titles remain visible.

## 2. Desk · Follow one passage through practice

The gallery moves from *Fluency and familiarity* in §4 to a graded question on *Retrieval practice* in §1. Saving a note and pressing **R** starts the daily queue. A learner following those instructions never tests the idea just written.

Keep three frames. Follow the save message to **Open saved note**, choose **Make card**, write a question and save, then choose **Practice**. Both [save messages](../src/Notice.tsx) support **G O**. Name the tappable controls on Phone. This matches the guide’s ungraded first exercise.

**Check** · The revealed card should cite §4 and the new note. Practicing it should leave its schedule unchanged.

## 3. Studio · Keep the draft within reach

`Studio-write-mobile.png` shows nearly the same view as the opening board. Only the status confirms a draft exists. [Below 1010 pixels](../src/studio/studio.css), writing follows every evidence lane.

Keep the existing tools row within reach while scrolling through evidence. Label **Write** as **Resume draft** when text exists. Bring the whole paper into view when it fits, including **Save synthesis**.

**Check** · Reveal the sources, inspect the last complication and return to the draft in one tap. Have the [phone capture](../scripts/screens.mjs) take this action after resizing so the final frame shows the revision.

## 4. Flow · Give the comparison more room

In `Flow-check-mobile.png`, the landscape announces “Step 3 of 4” above a second progress display. The explanation starts about 766 pixels down an 844-pixel screen.

Keep the full landscape on entry and desktop. During phone exercises, combine the step indicator and session controls into a compact header. Reset the actual scroll container on step changes. [Flow](../src/Flow.tsx) resets `.flow-main`, while [phone styles](../src/flow.css) scroll `.flow`.

**Check** · At 390 × 844, compare the complete example answer with its source without scrolling. Repeat with a long note and verify that Check opens at the start of the source.
