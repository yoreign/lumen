# First-session code review

The review traced event handlers, selected note IDs and saved study data across the first-use workflows. The scenarios below are regression checks from source inspection. No browser runs were performed for this review.

## Highest priority

1. **Keep guided practice ungraded.** Start with a note that has a card and another deck with due cards. In the study guide, press **1** and use **Space** to start. Reveal and rate a card. The practice button and guided keyboard path should agree on the selected note, its cards and the unchanged review log. Verify that a normal scheduled review outside the guide still records a grade.
2. **Keep the selected note after editing.** Give two notes the same tag, filter by that tag and open one. Remove the tag, save, then press **C**. The card should target the note just edited. Repeat with a search term removed during a rename. The route ID can stay unchanged while the focused record changes. Ordinary typing in search should still narrow the list.
3. **Preserve the connection explanation.** In Flow, select a second note and write why it matters. Change the selection, clear it, or leave Flow and delete that second note. On return, the learner should be able to recover or deliberately discard the text before saving. The original reason must never transfer silently to a different idea.
4. **Use the corrected reflection.** Save a Flow reflection, open it in Notes and revise its claim. Return to completed Flow and make a card. Its answer should agree with the current note. Using the same card builder in both places avoids a stale session draft overriding the correction.

## Small-library checks

- With no examples, the study guide should offer note creation. With one note and no cards, it should offer a first question from that note. Studio should let the learner create a board and keep that note as evidence.
- In Discover, add a second unrelated note and use **All unconnected notes**. Compare the pair, reverse the direction, add a link and undo it. Verify which note owns the link and that the pair is available again.
- Save a new item and dismiss its confirmation. Press **G O** after editing a different item. The shortcut description should match which save actions it remembers.

For related executable coverage, see [the study guide](../tests/integration/tour.pw.ts), [Flow](../tests/integration/flow.pw.ts) and [library recovery](../tests/integration/durability.pw.ts).

## Follow-up verification

In the revised production build, the guided Desk step uses the same ungraded action for its primary button, Space and R. Closing the guide restores the daily queue. A Chromium test also checked the saved history after a reload. The [study context checks](../tests/integration/study-context.pw.ts) reproduced the original selection, explanation and stale-answer scenarios and passed with the changes. The [capture checks](../tests/integration/quick-capture.pw.ts) followed the source through the note and practice card and checked the exported data.
