# Predicting recall of one passage

**Try one optional check at a time.** Start from a question in Notes or a finished Flow reflection. Bring it back on Desk after 24 hours. Keep ordinary study available. Design review of the working tree after `e069a39`.

## Which approach fits?

| Approach | Effort and choice | What the result means | Data and risks |
| --- | --- | --- | --- |
| Next scheduled grade | Little effort, requires a card | Delay varies from minutes to weeks. Grading follows reveal. | Must match a specific card and grade through edits, undo and deletion. |
| Two-week comparison | Small addition for enrolled learners | Rubrics and 48-hour checks, assigned readings only. Predicting might change study behavior. | Extend comparison validation and export. Leaves personal passages out. |
| **Separate question** | One choice and a short return visit, no card required | Known cue, actual delay and first attempt. Self-scoring and extra study matter. | Bounded record, reminder and backup support. Leaves FSRS alone. |

In `recall/scheduler.ts` new cards are due immediately. Learning steps take 1 and 10 minutes. The daily allowance can defer introductions. Multiple cards can share a note. `Review.tsx` logs grades after reveal, omits practice and removes undone grades. The next log cannot reliably answer the learner’s question.

## The smallest useful loop

1. **Predict.** Offer **Save and predict** as a secondary action or **Predict recall** beside a saved question. Preserve ordinary Save. Preview and freeze one standalone cue and a checkable reference from the note or original quotation. Flow can prepend a revealing title or ask about “this idea.” Allow local edits. For the musician passage, try “Why might a musician feel ready yet struggle without the score?” Ask “After a day, how likely are you to explain the key reason without help?” Offer **Unlikely**, **Unsure**, **Likely** without a default.
2. **Return.** Confirmation starts the clock. Show the local opening time in a neutral Desk reminder separate from due counts. An evening start excludes the next morning. Offer resume or cancel. Avoid previewing the target in Recent notes or MiniMap. Never replace a pending check silently.
3. **Retrieve.** Open after 24 elapsed hours. Flow normally shows the source first, so use a separate opaque dialog. Render only the cue, including for screen readers. Accept Ctrl/⌘ + Enter or explicit **I don’t recall**. Lock the response before revealing the saved reference. Escape and reload must preserve the stage.
4. **Compare.** Mark **Complete** for the agreed point in any words, **Partial** for a gap or **Missed** for a wrong or absent answer. Ask about rereading, review or help since predicting. Only then show “Likely · Partial after 27 hours” beside the attempt and reference. Offer the linked note, **Make card** or a masked Atlas branch if relevant.

Show raw counts per prediction, e.g. “Likely · 3 complete, 1 partial, 2 missed out of 6.” Include only first responses submitted **at least 24 but under 48 hours** after confirmation with no reported help or restudy. Show exclusions separately. Late or assisted answers still get feedback. Unfinished checks never count as misses. Avoid inferring calibration from one answer or comparing these selected examples with FSRS’s 90% target.

## Implementation checks

- Add an optional working field in `store.ts`. Keep one check ID, note ID, cue, reference, prediction, response, exposure, grade, stage and times of confirmation, opening and submission. Bound each text field, e.g. 2,000 characters with explicit shortening. Retain only counts after feedback. Offer reset. Clear pending text on note or example removal. Avoid note history, Flow drafts and review records.
- Writes are optimistic. Require committed stage changes for the same ID before revealing the reference or prediction. Count once across double submission, conflict or reload. Validate stages, bounds and ordered timestamps in `backup.ts`, following `lab/validation.ts`. Version backups containing checks to prevent silent field loss in older readers. Test restore, recovery, replacement and failed writes.
- Recheck device time on actions. Exercise exact cutoffs, DST, clock rollback, suspended tabs, delayed submission, edited notes, hidden answers and keyboard focus. Verify identical cards, logs and daily allowance afterward. The extra retrieval can itself change later memory.

## Evidence boundary

[Rhodes and Tauber (2011)](https://europepmc.org/article/MED/21219059) found better relative ordering of items by later recall when learners delayed the **prediction**. Here the prediction is immediate and the **test** delayed. [Roediger and Karpicke (2006)](https://europepmc.org/article/MED/16507066) found that restudy increased confidence while retrieval led to better delayed prose recall at two days and one week. Neither abstract establishes that this feature improves learning or that the proposed window is optimal.
