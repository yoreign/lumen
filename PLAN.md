# Lumen • build plan

## Lumen 2.3 • Everyday use and updates

Keep one [workspace menu](docs/navigation.md) with one current destination. Use the header for actions that make sense in every workspace. A reader who opens a note from a tag or the Inbox should be able to go back, reload, or resize the window without losing that context.

Distinguish saved work, unsaved changes and drafts held in a tab. Make it easy to resume a draft and reach [backup and recovery](docs/backup.md). Keep creating and studying possible when a secondary panel fails to load. Separate removing examples from clearing the whole library.

Give the local edition an [in-app update path](docs/app-updates.md) on both launchers. Keep checks voluntary. Verify each update before switching, keep the earlier installation available and leave the final reload to the reader. Protect a newer offline copy from an older launcher.

## Lumen 2.2 • From a passage to a train of thought

The [study method](docs/method.md) starts with two choices. Mark a passage in a book, or capture a thought from anywhere. A highlight, its margin comment and its row in the book’s reference note share one identity. The Inbox holds flagged entries and unfiled fleeting notes. Either can lead to a main note, a flashcard or both.

Main notes hold one idea in the reader’s words. Keep numbered sources and related study material alongside the idea. In [Connections](docs/connections.md), preserve original branches across renames and later links. A train follows saved branches and links. A Topic hub is a curated set of starting points. A structure note is a deliberate sequence of main notes in Maps. Its author chooses whether it appears in Connections.

Protect the reader’s decisions. Show each live use before deleting a reference entry and require a manual unlink or replacement. Keep [recovery copies](docs/history.md#deleted-reference-entries) separate from the rolling edit log. Include them in [full backups](docs/backup.md).

Offer [focused Codex actions](docs/models.md#codex-with-chatgpt) where readers already study. Start with a guiding question for notes. Preview every request, including the exact selected text or scan. Keep decisions about editing, splitting, linking and grading with the reader. Preserve offline study and the existing appearance settings.

## Lumen 2.1 • Moonlight and local setup

Give Flow’s indigo sky, illustrated mountains, cream type and amber controls a home across the whole library. Keep Day, Night, System and individual reader choices. A learner can switch from Settings or the keyboard, or open a local Moonlight link. Make the theme work in small windows, on the map canvas and in the portable trial.

Ship a single handoff to Codex containing the ready-to-run local app, exact matching editable source, a short prompt and a read-only setup check. Keep the local address stable across upgrades. Verify a fresh install, an existing library, and offline use. Check the public repository for personal metadata before pushing main, then test the setup instructions from a clean checkout.

The first review found two ways setup could appear to work while features were missing. The source build now stages reader assets explicitly, even when npm skips install scripts. The local check requires representative PDF, OCR, theme and search files before comparing every static file with the offline manifest. A second pass compares the running server with the chosen copy. The [Codex guide](docs/local-codex.md) also covers an older build cached by the browser.

The first public checkout at `4fea9e1` rebuilt all 388 app files and the single-file trial identically. The portable and source folders in the combined kit matched the individual editions. The public branch uses GitHub noreply attribution. Keep books, backups, build output and personal configuration outside version control. The standalone guide now shows each step on desktop and phone in both Day and Moonlight. Press **M** to compare the same step.

The offline upgrade preserved the Night setting and the test library. The setup link selected Moonlight and opened the reader with the same stored books while still offline. Rebuilding the combined ZIP from its source folder with install scripts disabled produced the same portable app, archive contents and trial. The full three-browser run uses the compiled files and tests extracted from the release.

WebKit caught a first-frame contrast problem on the Night answer sheet. Both the card and the answer started at 35% opacity. The 2.1.1 fix keeps the short vertical movement at full opacity. Pausing the animation reproduced the problem on 2.1.0. On 2.1.1 the paused-frame test and the Night accessibility scan both passed in WebKit.

The patched kit served every expected response at the daily address with Node.js and Python. Firefox and WebKit both restored offline trial work in the local edition. Direct upgrades from 2.0 and 2.1.0 kept notes, attachments and reading preferences. A separate checkout of 2.1.1 and a clean kit build reproduced the same app and trial.

A separate Firefox check traced 12 returns from writing to evidence. Each restored the same position. A stricter Studio test verifies the return button is visible and both taps move focus correctly.

### 2.1.2 • Keep typing in the chosen field

A fast move to a second field could redirect the next keystroke back to a recall question, an inline link or the front of a suggested card. Tests recreated each failure on 2.1.1. Both editors set focus during the form update. All three browsers kept the input in the chosen field when the writer moved before the next repaint. The original Flow exercise also passed in all three. Chromium upgraded offline from 2.0, 2.1.0 and 2.1.1 with the full test library intact. The final run recorded 1,399 passes and two browser-specific skips across the three engines. See the [verification record](docs/review.md).

The [local Codex request](LOCAL-SETUP.md) works with the combined kit or a new Git checkout. The local app and trial are built from the same source. Use **Settings → Appearance → Moonlight** for the Flow palette. Choose **Auto** in the reader to follow it.

## Lumen 2.0 • Ready to try

The four workspaces share one library. Start with the [ten-minute exercise](docs/try-lumen.md) or [open a book](docs/reading.md). The [verification record](docs/review.md) covers the full release. The study design and its limits are in [Method](docs/method.md), [Learning science](docs/science.md) and [Models](docs/models.md).

The standalone trial is temporary. Keep a downloaded backup before closing or reloading. For regular study, extract the local edition and use the same browser profile at the same address. The trial, portable edition and source downloads include no personal study history. The existing hosted preview remains on 1.1. The verified 2.0 release is distributed locally.

## Release pass • 30 December 2026

Resumed at `2f336c3` on the user's request. The goal is one dependable study library. The first screen should offer a short path into the full reading and writing process, with ordinary keyboard-driven review one action away. A returning reader should be able to resume a capture, a train of thought or a piece of writing without setting up a session again.

1. Evaluate related-note retrieval on independently written examples before enabling the optional local model. Make results inspectable and keep search, deliberate links and card prompts available offline.
2. Improve the first session and daily handoffs. Protect interrupted writing, source checks and blind attempts. Keep a clear distinction between a suggested connection and a link the learner has approved.
3. Run a fresh independent walkthrough and focused browser regressions. Package the integrated trial and persistent local build, then exercise them using disposable profiles. Rerun the full unit, browser, offline, migration and packaging gates on the release candidate. Record results and the limits of what was tested.

### Offline matches and first use

The 128-dimensional English table in `ce72bcc` retrieves 31 of 64 independently chosen associations in the first six results, compared with 24 on the smaller table. It also returns candidates for every distractor. Keep this optional, expose the texts for comparison and ask the learner to name a link. [The model guide](docs/models.md) records the source, score limits and local processing. Fifteen targeted discovery, paired reflection and map writing scenarios each passed in Chromium, Firefox and WebKit. The resumed 38-case checkpoint also passed in Firefox and WebKit. The checked pair in `22e04d8` survives a visit to the cited passage, provided the learner returns to the same attempt with the same evidence. A reload keeps the draft for another comparison.

The guide now starts at a sentence in *The Art of Memory*. Reading the source and seeing the example note do not create a map. Explicitly trying the sample brings six notes into a train. Use the same map for a paired explanation, a card and an answer in Studio. A returning writer should see the most recently edited map, an entry to their draft and a count of captures awaiting development. Respect a hidden Studio board at every entry point. Independent review found that the pin dialog could expose membership and that the delete preview missed a note used only in a map. Verify both corrections with recovery and narrow screen cases before packaging.

### Independent study rehearsal

A reader took notes on lake ice, tried the daily plan, wrote a synthesis and left an individual Flow answer half finished. Follow the five friction points found during this exercise. A saved response needs a visible route back. A first personal card should appear ahead of new example cards. A map should lead back to a claim’s original margin note even before adding it. Dragging into white space at the end of a PDF line should keep the intended range. A short laptop should show feedback and Save together.

Keep the distinction between an ordered map and explicit links visible. Inspect outgoing links and backlinks from the current step, compare the selected pair or add a linked note from outside the map. Use the learner’s own question when suggesting a Studio review card. Make the saved synthesis easy to follow back to the paragraph. Check the complete library under interruptions, restricted storage and offline use.

### From a source to a second session

The return visit now combines the most recent map, Studio and individual Flow with access to the inbox. Separate the actions that change a schedule from ungraded practice. A map includes the cards on its steps, exact citations and most recent live synthesis. A newly written synthesis can have a shorter review answer. Only suggest enabling that card automatically when the learner has written a question.

Carry the selected relationship into Studio in its original direction. A repeat click on the selected step should keep the same partner. Reveal a long explanation by keyboard without toggling hidden sources. Keep a focused editor clear of its save bar, guard rewritten answers during browser navigation and recover an interrupted Flow answer if an old archive lacks the original note. Check these paths with the same examples on small and large displays.

Verification so far includes 30 map, capture and navigation scenarios, nine return-visit and publishing scenarios and five focused synthesis and Studio scenarios in each of three engines. The final candidate will repeat the complete set and check backups against the distributed files. The printable guide, app guide and visual tour should each show one continuous learning exercise.

### From a highlight to a question

An independent rehearsal on a laptop and phone used the delayed effect of a shower tap. Keep a saved highlight ready for **C** or **M**. A margin note can become a factual card immediately. When the learner finishes, **G O** should open the result without typing into a new draft. If the learner has already focused a notebook row, its local keys must use that row. If an unfinished observation is attached to an earlier excerpt, keep it there and explain why.

Follow the newly made link into its inspector. Let the learner see its direction, decide whether to add the other idea to the map and compare the selected pair. Check the whole path with a delayed write, a rejected write, repeated input, a long chapter on a small phone and separate saved and unsaved paragraphs. The walkthrough should illustrate the same decisions with the musician in *The Art of Memory*.

The main rehearsal produced 71 reference screenshots, including the 12 steps in desktop and mobile form used in the visual guide. Its offline document passed at seven widths. A review uncovered a phone picker reflow that discarded mid-chapter marks. The picker now stays in place so a reader can make a card or select the next sentence. All 11 focused passage checks passed on Chromium, Firefox and WebKit, including the saved words and the accessibility of the draft count and notebook button.

### Release rehearsal and recall

The first integrated 2.0 candidate at `ec27e64` passed 631 unit checks and four portable package checks. In isolated Firefox and WebKit profiles, both the guided exercise and a personal session worked from a single local HTML file with networking disabled. Imported books, a note and a review survived the move to the persistent edition. After restoring and reloading, each browser's export matched its original trial download byte for byte.

The first candidate rebuilt from the standalone source archive using a cached, clean dependency install. The rebuilt trial, unpacked archive contents and app files matched the originals. In the next revision, solo Flow withholds titles until requested and avoids offering a card cue that repeats the answer. Studio brings the title and claim into view on return to a step in a long outline. All 16 targeted solo Flow and Studio cases passed on each browser engine. Repeat the exercises on the distributed files and record the complete results.

### Integrated candidate • `a265705`

An independent reader flagged a focus problem after returning to a long shelf. At 320 × 568 pixels the title had focus 927 pixels from the top of the window. Reveal the selected book after navigation, provided the learner has not moved. The retest put the title at 347 pixels, with its controls in view. In a separate rehearsal, remove a paused answer’s source, resume it and check that saving a different citation requires an explicit choice. The six book recall cases passed in each engine. The original Chromium shelf test selected the first book in descending order. The corrected case starts with the last one off screen.

All 632 unit checks passed with a single worker at normal priority. A lower-priority run during concurrent browser checks exceeded two default time limits. The repeat used the original assertions and time limits. Both the Node and Python launchers and both archive checks passed on Linux. Use the extracted local app and matching 456-case suite for the final browser pass.

### Download tests

The guided session passed without network access in Firefox and WebKit. A separate trial test now exports the session after importing 12 supported Anki cards, adding an EPUB and a scanned PDF, and making a new card from a checked line on page three. It verifies that the field guide, the original reference note and the grade survive alongside those imports. The portable edition received the backup, reloaded and produced an identical export in each browser. The files were 665,299 bytes in Firefox and 559,514 in WebKit. Each engine renders its own scan fixture.

Offline upgrades from the 1.2 and 1.3 builds succeeded in Chromium. A note saved while the old version was still open survived the update and offline restart. Both runs retained 16 notes and 19,457 bytes of attachments. A prior browser run exposed an outdated H shortcut label in the test for phone help. The revised test checks the new wording together with its binding.

The illustrated tour follows one reader from a passage through a margin note, card, claim, map, paired explanation, written synthesis and shortened review answer. It uses 24 of 71 captures from the production app. The standalone gallery passed at seven widths from 320 to 1600 pixels, including keyboard navigation and three automated accessibility scans. The four-workspace overview and printed study exercise accompany the offline tour.

### Final application and test snapshot • `d564cb9`

Independent review caught a short title that could repeat the first complete sentence of an answer. Check it against the generated question, keep a shorter topic usable, and leave a hand-written question alone. All 633 unit checks passed. The revised phone help and Flow checks passed separately on Chromium, Firefox and WebKit. The same production app, extracted from the portable archive, now serves the full browser suite from its matching source download.

Firefox and WebKit each completed the offline guided exercise and transferred a mixed library again. In both, a search for the restored ice card reached the scanned PDF at page three. The 1.2 and 1.3 offline upgrades passed again. A clean build from the source archive with cached dependencies reproduced both archive contents, every compiled file and the HTML trial. The complete run used the same 456 cases in each engine. Chromium passed all 456. Firefox and WebKit each passed 455 with one Chromium-specific worker interception excluded. No applicable tests failed. Subsequent changes to the illustrated guide and release records leave the tested application and test sources unchanged.

## Historical checkpoints

### Requested pause • 29 December 2026, 21:52 UTC

The last integrated application checkpoint is `733a0f8`. Development and local test sessions stopped at the user’s request. Current downloads predate this integration. No new release has been published.

The PDF-to-publication rehearsal including fresh-profile restore passed on Chromium, Firefox and WebKit. The later 23-case assistance and discovery batch passed on Chromium and Firefox. WebKit was deliberately stopped after 16 passes, with one scenario interrupted and six unstarted. The new branch, placement and cross-map link journeys also passed on Chromium. The most recent example-file protection changes have focused tests, not a full release gate.

The offline similarity experiment is saved separately from the active UI in this checkpoint. The 2,227,610-byte English Potion table, notices, packing script and initial encoder are present. There is no live semantic retrieval path yet. The first few toy examples showed a spurious match as well as good matches. Resume with independent evaluation before deciding whether to keep that feature. Browser language suggestions use an optional browser API tested with a simulated provider.

The remaining learner work is to give the combined journey a visible starting point, return from a citation to the checked pair when evidence is unchanged, and fix Ctrl/Command+Enter outside the text field and W on completion. Then finish review, cross-browser, offline and restore checks and build new downloads. The checklist below the current priorities also contains historical work on earlier versions.

## Current work • One study library, 29 December evening

The user has tried the four workspaces and wants an integrated system. This takes priority over the earlier prototype comparison. A learner should be able to select a sentence, separate a fact from an idea, revisit the source, follow a trail of connected claims, and publish a piece of writing without re-entering material. Keep the earlier standalone paths to reading, thinking and review available.

### Decisions

- **Capture with a purpose.** A highlight keeps wording. A reference note adds the reader’s marginalia. A fleeting note catches an observation without asking for a source or category. These two forms of capture share an inbox. Filing a capture preserves it. Existing notes remain main notes, even when they cite a book.
- **Develop a claim.** A main note can stand on its own. Develop one or more from a capture, preserving the original, its exact citation and a backlink. An existing idea can acquire a supporting passage. Keep links explicit and encourage a short explanation of the relationship.
- **Choose what to rehearse.** A factual card can come directly from a selection or any note. Offer editable, source-grounded question, definition, equation and gap suggestions. Make it easy to see the source and existing cards before saving. Include an optional on-device language model when the browser supports one, with a clear offline alternative and a review step before any changes.
- **Organize by meaning.** Topics remain open-ended tags. A hub curates entry points. A train of thought gives an authored order and supports side branches. A searchable index lets a learner return by topic or named map. Map membership, evidence roles, and direct links between notes answer different questions. No extra links or supporting claims are inferred from proximity.
- **Give a map one identity.** An optional structure on the Studio board holds a short premise and ordered live note IDs, with an optional reason and nesting per entry. The outline, visual Atlas, group practice, thinking in Flow and writing in Studio operate on that same collection. Reordering evidence leaves the authored outline alone. Flag missing members, even if another note takes their title.
- **Let Flow bridge ideas.** Keep the individual explanation and comparison session. Add a focused opportunity to explain the relationship between two chosen ideas before looking, compare, then keep an authored connection or note. A study session never silently grades a card.
- **Finish in Studio.** Keep the selected map and its outline beside the writing. Invite questions, counterexamples and explicit support. Trace the resulting synthesis to its notes and sources. Keep writing useful outside the app through a portable export.

### Validation strategy

Use the lake field guide and a fresh book to exercise fact → card and observation → main note → map → explanation → writing. Verify keyboard-only operation, small screens, light and dark modes, deliberate cancellation, failed writes, backups and independent review. Preserve existing user data through versioned storage and test upgrades offline. Rebuild user downloads only after clean rehearsals. Record research scope and adaptations in [Method](docs/method.md).

The previous pause finished at `8e3123f`. On resuming, all four pending book recall tests passed in Chromium, Firefox and WebKit after making the Likely selector exact. The WebKit journal failure was reproduced by holding a database transaction. Show the distinction between a selected mark and its completed save before a deliberate reload.

### Implementation record

- **Capture and persistence.** Version 8 backup records preserve typed notes, earlier revisions and named outlines. Older untyped notes remain main notes. The capture inbox, filing and multi-claim development work across the reader and notes. G J opens a passing thought, G I opens the inbox and Esc leaves margin typing. Markdown carries note roles and filing. The full backup keeps live citations and attachments.
- **Shared map identity.** Maps now have dedicated addresses in Atlas. A map ID also selects the writing board and the pair exercise. Preserve the last chosen member in this tab. Keep the existing network and individual Flow sessions reachable without changing the selected notes or overwriting work.
- **Offline suggestions.** Begin with reversible prompts based on the learner’s own text. Model access is optional and limited to an explicit on-device request. No API keys, remote study data, or automatic links.

- **Integrated checkpoint `3f5a331`.** The new map index, branches, search, topic and map practice, paired Flow, Studio outline, publication and export now work together. The 33 connected scenarios have passed on each of Chromium, Firefox and WebKit, including upgrading an existing board. Independent review is checking hidden sources and interrupted sessions.
- **Next design pass.** Make it easy to continue a particular idea, choosing a follow-up or a side branch at composition time. Invite connection suggestions across the library with the evidence visible and no automatic links. Exercise one book all the way to a saved, restored piece of writing, using the journey to tune navigation and first use.

### Connection and authoring pass

- The empty-library PDF rehearsal now reaches a filed reference, an edited and rated card, a placement in a map, a paired explanation, Studio evidence and publication. Restoring to a fresh profile and returning through the citation preserved the exact line and the PDF bytes in all three browser engines.
- **Continue thought** adds an editable main note after a chosen step or as a branch. **Find links** compares unlinked notes on the map and elsewhere. The learner can inspect a possible link in both directions, try a comparison or bring another note into the map without asserting a relationship.
- **Two local options.** Keep deterministic card and discovery suggestions always available. Browser language generation is optional. Explicitly review the source excerpts and any required download before running the model. Six browser-contract tests pass in Chromium using a simulated provider. For a useful offline fallback in more browsers, test a bundled English semantic matching model on examples where related ideas use different vocabulary. Ship it only if the comparison, time and size checks support its use.

## Original prototype scope and record

One local-first learning library. Compare the same material through four functional prototypes. Keep the path from a passage to a durable idea to retrieval short. The learner should be able to check a card against its source, and to come back a day later without rebuilding context.

1. **Desk** is a quiet daily home, with review queue, active books, recent notes and a live map. Start a review in one keystroke. Browse or import real books.
2. **Atlas** is a spatial workspace. Explore a neighborhood, connect ideas, pin positions, read an inspector, and start retrieval from the selected material.
3. **Flow** is a guided keyboard session. Read, recall without cues, connect the response to earlier work, and test it. Save work to the same library.
4. **Studio** collects evidence for a research question, including conflicting accounts and gaps. Write and test a synthesis across several notes and readings.

## Factory

The integration lead owns the architecture, shell, prototypes, notes, storage and delivery. The reader engineer owns local PDF/EPUB rendering and source anchoring. The recall engineer owns FSRS scheduling, study sessions and research notes. The independent reviewer owns browser acceptance tests and issue tracking. Each works in separate paths and commits to the same local Git repository. Integrate via typed contracts, run type checks, unit tests, browser tests and visual reviews. Reproduce, repair and retest findings before release.

## Release gates

- Real browser paths for reading, capturing, editing, linking, reviewing and returning to a source. No compulsory signup or remote book upload.
- Check keyboard, mobile, missing items, safe import, reload and backup recovery. Label sample material and explain tradeoffs. Document research separately from design hypotheses.
- Verify production build and serve it for personal testing. Provide how-to, evidence and limitations.

## Refinement pass

Browser trials found issues with typed shortcut keys leaking into new drafts, search focus, stale layout and navigation state, and backup round trips. The next pass prioritizes data portability, large collections, keyboard-only workflows, accessibility, mobile controls, and useful differences between prototypes. Test the bundled build in a clean profile and deliver a portable local copy as well as the preview.

## Daily-use pass

Independent reliability review identified paths where draft recovery and replacement data can collide. Check interrupted note and card edits against changes to links, pinning and schedules. Treat the ability to recover a learner’s work as a release condition. Test book bytes and study records together.

Extend search beyond titles and saved highlights so someone who remembers a phrase can return to its page across the library. Start an explicit local scan, provide progress and cancellation, limit retained results, and keep it keyboard-accessible. Evaluate the full study loop again in each mode.

## Study loop refinement

- Reader engineer develops a writing area beside the page so a learner can write while referring to the source. Preserve quick note and card capture.
- Recall engineer adds bounded study batches, aimed at large imports and shorter visits. All-due review and untracked practice remain available.
- Integration lead checks pace, navigation and visual continuity. Explore making the spatial and guided modes useful from the first user book onward, including guided recall directly from book passages, and make long-term recovery clear.
- Independent reliability review has reproduced and verified fixes for partial IndexedDB commits and silent file corruption. Include synthetic failures, a 500-book sequential backup test and a 50,000-card stress pass in verification.

## Spatial recall and practical review

With the reading-to-retrieval path tested on an empty library, evaluate how Atlas can turn exploration into a retrieval exercise of its own. Hide the labels of a note’s neighbors, allow reconstruction in the learner’s own words, and invite manual comparison. Offer untracked practice on missed items. Keep the distinction from scheduled reviews visible. Verify idle tabs versus active edits before directing the learner to all workspaces.

## Appearance

Keep the first visit warm and light. Offer an optional night theme and a system preference, with a dedicated evening landscape on Desk. Respect the reader’s explicit choices. Check the interaction between overlays, themes, accessible names and mobile controls at both extremes.

## Visual study and large collections

The accessibility scan now covers the eight main surfaces in day and night modes. Continue with two everyday challenges. Some essential material is visual, and a personal library can grow far beyond the examples. Enable a learner to crop a chart, mask key labels, answer from memory and check the full image. Keep a page citation, store images as separate files, and test export and restore. Independently review performance for large imports, link traversal and empty-library onboarding.

- Reader engineer owns selecting a page region and handing it to a card.
- Recall engineer owns image entry, mask editing, accessible comparison and rehearsal.
- Integration lead owns image validation, storage, recovery and backup compatibility.
- Independent reviewer runs isolated large-library and small-library trials and reports reproducible issues.

## Synthesis and recovery

Keep the three existing entry points and add a fourth, **Studio**, for work that takes longer than one guided recall. Collect references to notes and highlights around a question. Distinguish evidence for a claim, complications and open questions. Use keyboard or pointer to arrange sources. Hide them for a first account, check the account against the originals, and save a linked synthesis with a review question. Make interrupted boards resumable, include them in backups, and provide a compact phone view.

A daily workspace should let a learner recover from ordinary editing mistakes. Keep bounded, visible history for saved notes and recently deleted ideas, including metadata needed to reconnect cards on recovery. Confirm destructive actions, show what is retained, and offer permanent removal. Verify old backups, absent sources, duplicate titles, stale drafts and unsuccessful writes.

### Verification

Use independent fresh-browser tests for large and empty workspaces, upgrade and recovery, art and keyboard behavior on compact screens, and a real end-to-end study example. Validate the distribution and its startup guide in a clean directory. Keep the research rationale separate from the design of each workspace.

## Reader to research

Give learners a short illustrated science workbook to test diagram practice, citations, bookmarks and the ability to recover their work on a new browser. Add equation support in notes and cards with local fonts, bounded rendering, no trusted commands and safe fallback to source. Give every book a notebook connecting source passages with related cards and practice. The integration review identified risks in two-tab research, comment dismissal and testing oneself from an existing draft. Keep the writing area responsive at scale. Track the original recall attempt separately from any synthesis written with the material visible.

## Make relationships explainable

Test whether a learner can say how and why a note connects to a second one. Offer an editable phrase on a directed link with room for the reason. Show that phrase from both ends, keep ordinary links simple and let a useful explanation become a card. Exercise direction, text references, renames, deleted targets, history, backups and library export. Improve fast branching and moving between ideas in a mind map.

The recall engineer will also evaluate local conversion of common Anki deck exports against fixtures made independently with Anki. Keep TSV exchange and honest conversion previews. Reject unsafe or unsupported data. The reviewer will independently check the evidence and provide a short method for comparing the workspaces in everyday study.

## Recall the map and protect offline access

Turn an Atlas neighborhood or a missed branch into a visual retrieval question. Let learners mask a concept or its relationship, edit the question and rehearse it on the existing schedule. Keep the underlying image available as a local export. Make visible clues and the full answer available separately to a screen reader. Test the map controls with arrows and with touch.

Keep an explicit offline copy under the learner’s control. Check the contents of each build before activating it. Preserve a valid previous copy if an update is incomplete. Provide tools to check, repair and remove offline files independently of study data. Simulate a stale server response, a damaged asset, a successful upgrade and a disconnected restart.

## Long sessions and returning learners

Reproduce daily workflows with a large, imported collection and real elapsed time in browser tests. A collection of 10,000 new cards exposed an unmanageable first session. Separate scheduled work from an adjustable daily allowance for new cards. Show the remaining reserve and the next time a review becomes due. Test the boundary at midnight in local time. Keep exercises separate from graded work even when following a citation and coming back partway through a review. Preserve filters and typed work while navigating within the tab.

A phone-size trial of a long EPUB exposed three problems. Correct inaccurate page-note jumps, ignore stale offscreen selections when writing a note and make every match accessible even when the query appears more than a hundred times. Distinguish links to several headings within one EPUB section. Exercise importing, changing, restoring and comparing data across the workspaces.

## Guide and personal comparison

The study guide at `#tour` carries one note into the four workspaces. Keep the quick path separate from deliberate practice. Show the action in the workspace, support keys 1–4 and a fast return with G T. Check actual grade logs and the empty-library path. Retain the ten-minute written guide.

Offer a second, opt-in check of learning after a delay. The reviewer prepares original readings and answer keys. Use a separate demo for learning the controls. In the real comparison assign two distinct lessons to each study routine, balance the order, record time and keep the delayed application prompt hidden until recall is submitted. Keep study material out of the ordinary queue, preserve in-progress work in local backups, and let the learner choose whether to copy checked ideas into Notes. Describe the limits of comparing a few self-rated activities explicitly. No automated messages or efficacy claims.

## Durability under everyday use

The independent reviewer reproduced a tab with Settings open pairing older metadata with files restored later in another tab. Check the saved revision around every export, explain how to refresh safely, and preserve the ability to recover unsaved work on a conflicted tab. Verify with independent browser profiles and use synthetic data. Check typed responses, formulae, graphics, note links and offline assets after reloading or changing libraries. Keep the first running preview available until the new build passes.

## Finding overlooked connections

Keep the four main modes. Add a dedicated discovery view to Atlas with direct access from Notes. Prioritize passages where someone already mentioned another note by name without linking it. Also show uncommon shared language, shared topics or a mutual linked idea, with the evidence for each suggestion. Offer a separate cross-topic filter. Support keyboard comparison, direct linking in the chosen direction and explanation in a new bridge note. Do not add any link without the learner’s choice. Keep normal reading and note opening quick even when many thousands of notes exist.

## Scanned reading

The reader specialist is testing whether an optional recognition step can turn scanned material into editable text for cited notes and cards. Keep processing local and explicit. Check cancellation, model size, language limits, accuracy on a generated raster example and disconnected use before including the result. Preserve ordinary text selection and image masking as independent features.

## A learner’s first session

An independent tester is working from the built interface without being led through its controls. The first passage exercise exposed two gaps. Saving from a book gave no direct route to the new note, and a new card copied the quotation ahead of the learner’s own explanation. Add deliberate open and practice actions without interrupting the reading position. Prefer the note text on cards made from notes and retain a clear quotation option. Check the keyboard paths, the tablet layout and a direct start with no examples. Use fresh profile tests to validate the actual saved source, note and schedule.

## Preserving study context

A live tester showed that checking a citation during a scheduled review can replace the saved reading position. Open references temporarily and offer an explicit way to continue reading there. The reader specialist owns position handling and cross-format tests. Keep returning to the prompt or reflection easy.

The code reviewer identified two other handoffs to test. Give the study guide's Desk step a consistent ungraded action for mouse and keyboard. Preserve an unfinished explanation if its second note disappears or the learner changes it. Verify the actual backup and grade history. Make timer controls accessible during a session and keep a running or paused countdown through a tab refresh without saving timer data to the study library.

## Map clarity and reading traces

The learner's phone check showed 4 px labels after selecting a node on a tall map. Prefer a neighborhood around the chosen idea when the detail sheet is open. Reserve the Fit button for getting an overview. Delay activation until the touch click arrives so the panel cannot catch the rest of that tap. Show the original order, label and rationale of a relationship only after a comparison answer is attempted. Keep the editor action visible when the diagram is taller than the display.

A passage that became a note should still be discoverable when rereading the book. Use a quiet indicator only when the document's native text can be located. Preserve selection, highlights, citation checks, screen-reader alternatives and hidden-answer practice. Test light and dark pages with duplicate passages, annotations at the same location and a book without a text layer.

## Commit a restore before returning to the library

The integration suite reloaded immediately after seeing the restored card count. Chromium reopened the prior library before the new transaction had completed. Treat a library replacement differently from an ordinary edit. Keep the prior snapshot authoritative until the write commits, show progress and preserve drafts on failure. The independent reviewer will probe this path with deliberately delayed transactions. Retest the original browser case, interrupted loads and cross-tab conflicts.

## A library that can hold a course

The restore fix, timer, improved trial and passage markers are now on the private preview. The interrupted restore tests rejected the earlier build and passed on the updated one. The combined check covered 21 scenarios including an immediate reload and the previous database format.

A visiting reader may have a folder of papers, several courses in progress and a few books they want to keep close. Let them select a mix of PDFs and EPUBs, inspect the proposed changes locally and make one deliberate addition. The reader specialist owns staged imports, per-file feedback and exact duplicate checks. Preserve the quick route for one book.

Make named shelves for overlapping interests without moving files. Preserve positions and annotations when organizing. Offer a way to keep up to three reads on Desk and mark a book finished. Make scoped study reachable from the filtered results. Keep scheduled work within the daily allowance and allow ungraded practice separately. Test imports, filtering, multi-book practice, keyboard and touch navigation, restoring a backup and old libraries.

## From a quotation to a durable idea

Follow a passage beyond its book. Make it easier to take one insight out of a longer note, explain it in new words, preserve the citation and connect the pieces. Verify link behavior, undo and recovery before using this on a reading notebook. Review how well longer-term feedback separates an immediately successful repetition from recall after time has passed.


## Transaction review for changes that affect a whole collection

A busy Chromium run exposed the same refresh race when removing starter books. A single bulk action now keeps the old view until IndexedDB has saved the new one. Import, example changes and restores share the transaction guard. The first eight checks on the fix passed, including a 127-book library and a two-book study session with exactly one scheduled grade. Run independent tests for interruption, a partial write and a competing tab. Keep normal writing responsive while clearly signaling pending saves.

## Separate ideas and later recall

Notes now use X to extract a selection or pick a Markdown block by keyboard. Copies carry the book reference and link back. A deliberate replacement preserves the earlier text in note history. The learner can keep writing in a second note while checking the original. Escape retains only the writing as a draft and drops the replace option.

The retention specialist added a comparison of scheduled grades 24 hours or more after the last recorded grade with faster repeats. Display the denominators, exclude first attempts and practice, and let a learner return to the source of a delayed miss. The cross-engine checks and shuffled 100,000-grade fixture are in the Insights tests and guide.

An independent reviewer reproduced two success messages before a write was safe and a stale draft during two quick edits. Route bulk cards and Markdown imports through the same committed update as books. Keep active typing responsive and display a saving notice for long transactions. Store a submitted copy until the change completes without treating it as unfinished work in the same tab. Check the failure and cancellation paths with intentionally blocked writes and a full browser baseline.

## Trying the prototypes

Deliver both a private live trial and a portable edition. Provide a separate self-contained walkthrough so the four exercises can be compared before installing or saving anything. Capture the real interfaces with example data. Include keyboard navigation, phone layouts and direct links into a running local copy. Test that every illustration works without a network connection. An independent learner advocate will evaluate first-use clarity, phone layouts and the cost of switching between activities.

## Learn the controls while studying

Keep the fastest paths one or two keystrokes long. Show a small destination picker when a learner pauses after **G**. Give it a way to close without invoking a second action or exposing a flashcard answer. Make **?** useful from a specific view, with a search field and the shortcuts relevant to that view first. Let a learner choose which workspace opens when they use the app’s plain address. A saved link must still open its destination.

Inside long books, keep a short history of deliberate jumps. Test following a reference and returning to the exact reading position, including from a citation on a flashcard. Check keyboard, touch, narrow layouts and the escape route back to review.

## First-use corrections

The [independent sample walkthrough](docs/usability.md) produced six specific changes. Reproduce them in the frozen edition before updating the product. Make the initial search keystrokes reliable when the editor files have not arrived. Keep the learner’s original question with their answer in both Studio and Flow. Give unchanged Studio publications a saved state and the research question a place beside a narrow recall editor. Turn the reader’s arrow instructions into usable touch controls. In Flow, suggest a relevant note from this part of the book and make resuming reading quick. In Atlas, distinguish a missed idea from a card available for practice.

An optional confidence prediction is worth exploring after these six issues. It should be tied to an actual later retrieval attempt with clear denominators and an ungraded option. It must never reveal a previous answer or prediction before the learner tries to recall.

## Daily plan durability

The first combined pass on Chromium exposed an immediate reload restoring the old daily allowance. Commit the new allowance before publishing it on Desk and keep a live review mounted while saving. The focused nine-case Chromium run passed, including a held write, an injected storage error, a retry during a revealed card and the original midnight scenario. Keep the test in the ongoing cross-browser pass.

## Preserve an editable question with the answer

A Flow reflection and any ordinary note can carry an optional recall question. Keep it separate from the answer through draft recovery, history, the reading log, Markdown transfer and the library backup. Use it as the optional cue in a later Flow session or as the starting question on a new card. Existing scheduled cards retain their wording. Show a section-specific connection after recall and make returning to the passage possible in one step. Offer an explicit action for a missed map branch even when that branch has no flashcard.

## Capture without waiting for an editor download

Holding back the editor and Markdown files reproduced lost first letters for both N and A. Make the fields available with the app shell, keep expensive previews optional, and share native dialog controls. Keep existing editor drafts, keyboard behavior, math, extraction and guard behavior. Compare the first-load bundle before and after the change. Run the next production gates from one snapshot of both product and test code.

## Input and browser baseline

A frozen development build now starts with the search, creation and editor fields ready. The first JavaScript bundle grew from 130.1 kB to 142.7 kB compressed. The Markdown renderer, math engine, form previews, full secondary dialogs and PDF parser remain separate. First-launch note and card typing plus Tab, Escape, reload and resume pass with delayed modules.

The first long Chromium run passed 195 of 199 cases. Two failures exposed initial keyboard input and daily allowance persistence, both passing on targeted retests. One Studio check picked up a new accessibility assertion after the app was built. The revised Studio passes the new check. Another Studio case caught text appearing while a PDF was still rendering. Keep initial selection input with the page it belongs to. Check older builds against matching test files, since ongoing work changes both expected behavior and test cases.

## A one-day recall experiment

Use the [design and evidence review](docs/forecast-review.md) for a modest optional experiment. Capture one checkable question and a prediction on a note or Flow reflection. Show the question in isolation at least 24 hours later. Commit the response before revealing the reference and commit the self-grade before showing the prediction. Keep late or aided responses separate. Never grade a flashcard, change the daily allowance or enroll someone in the personal comparison as a side effect. Minimize stored data and provide controls to discard the experiment.

## A library that survives a new release

Take the [portability review](docs/portability-review.md) into the next release. Keep older archives readable. Make incompatible writers fail closed when records require new fields. Test upgrades on real local stores, including an older tab, a held draft with an edited image and a computer without a network connection. Put private export scope beside the actual button. Investigate whether splitting large archives safely can remove a cumulative size limit without sacrificing support for current files.

The reader has now passed 320px and 360px touch trials in three engines. The one-day check has passed its model and backup tests. Next, try it with blocked writes and simulated elapsed time. Use one frozen source and test snapshot per complete browser pass, and keep the earlier preview available while storage migration is in test.

## Verification and highlight follow-up

Test offline upgrades on the earlier compiled editions with real browser caches. Verify a downloaded file before any restore and compare it against the current revision. Cover aggregate metadata with a 138 MiB transfer. The browser library and the downloaded file remain separate.

For readers with many marked books, trial a [shelf-scoped Highlights view](docs/reading-inbox-review.md). Derive whether a passage has a live citation from its exact source. Preserve uncertain matches, review the original without losing reading progress and open the same note and card editors the rest of Lumen uses. Use J/K for navigation and advance on a committed citation. Keep this trial inside Library.

## Lumen 1.1 and the next use test

The saved 1.1 release passed both direct offline upgrades and a clean rebuild of its downloaded archives. The four-mode walkthrough also rebuilt in the extracted directory. The ongoing full-engine checks use matching test snapshots. Continue tracking earlier failures separately from tests of work in progress.

A mixed PDF and EPUB shelf now supports the [Highlights trial](docs/highlights.md). The exercise captured two pins, an explicit idea with a wiki link and a question. Both reading positions and all citations survived backup and restore. A frozen browser write, quota failure and retry left the selection stable until commit. The trial also exposed two defects now fixed. A reused element key could leave more than one quotation visible and removing a form control could disable the save shortcut.

## Search and phone workspaces

The [search review](docs/search-review.md) and [first-impression review](docs/first-impression.md) give the next iteration measurable goals.

- Keep **Ctrl/⌘ K** quick on first use. Let exact workspace names, keyboard scopes and a small action set coexist with deep record matches. Test 101 competing notes, repeated quotations and a 20,000-card library. Show why two similar results lead to different places. Keep full-book scanning deliberate and cancelable.
- Give the phone map unambiguous branch routes. Check the drawn endpoints against the selected note’s actual neighbors. Keep evidence and writing a short tap apart in Studio. Keep Flow’s artwork and reveal the active exercise sooner.
- Revise the standalone walkthrough to follow one claim all the way to an ungraded rehearsal. Make its phone instructions match the interface. Test the actual archive and offline app again after integration.

## Selection and recovery review

The [keyboard search](docs/search.md) now waits for the correct results before applying rapid input. Tests with 121 matching notes, repeated passages, a changed query over 2,505 notes, and 2,200 temporary drafts exercised result ranking and paging. The reviewer also reproduced a source switch that discarded a Flow response but left the previous material selected. Flow, Notes and Atlas now reopen a repeated explicit target even when browsing has not changed the URL. Drafts show their titles in New. A slow save still needs the tab to stay open.

The earlier Chromium snapshot passed 234 of 237 tests. A comparison deletion succeeded on a complete replay and remains under observation. A first-frame route failure reproduced and passed after moving the listener earlier. The third failure involved forcing a reload before a note finished saving. Holding an actual database transaction reproduced the empty library and verified same-tab recovery of the exact draft. Check the committed version and the interrupted version separately in the next run.

For Atlas, keep network positions stable while browsing. On phones, route selected edges through the gutter, mark their endpoints and distinguish indirect links. In the mind map, place the root above two columns of first-level branches, with further branches beyond each column. Try both layouts at 320, 360, 390 and 750 pixels with and without the inspector. Check real path geometry, zoom and motion, a manually moved note, a large neighborhood and a narrow night theme.

## Desktop and phone integration

The two-column phone map now exposes six full branches at 390 × 844 with the inspector closed. On desktop the force simulation still places each note. A second pass fits the actual rectangular labels, keeping manual placements fixed. Only the active routes take detours. Test all 15 selections against the rendered SVG and the note index, then verify pen, touch, mouse and keyboard input. The gallery rehearses the same musician example from §4 to its answer. It rejects a missing citation or a changed schedule.

The 1.1 Chromium run found a difference between immediate visible feedback and a committed write. A normal reload now waits for the commit to check durable storage. A separate blocked-write exercise interrupts the editor on purpose and checks the recovery badge and saved text in the same tab. The first-use search review with 50,000 notes and 20,000 cards found unnecessary sorting before typing. Commands now run without indexing the note collection. Full-library searches still take time, with cancellation and a guard on Enter to protect against stale matches.

## Primary-library review

Next, focus on material imported from real reading workflows. An independent reading review reproduced false matches across two PDF columns and missed equivalents such as a decomposed accent. The citation review found an ambiguous text fallback above the recorded location of a scanned quotation. Test each against small known sources and keep the original text offsets compatible. Cover delayed EPUB images and target IDs too.

For someone bringing existing notes, a saved highlight needs a path into an uncited idea. Start with one explicitly chosen note, preserve the note identity and history and verify the citation in the book notebook. For the learner revisiting two reflections from the same section, let them give each question a usable cue before saving it. Keep the current stages and avoid extra setup for short sessions.

The keyboard review reproduced a blank topic after **J** then **N** inside the Memory topic. Notes now shares its current filter with the blank editor action used by the keyboard, New menu and in-page buttons. New notes can drop an unmatched search without clearing a valid topic. A browser test exercises all four entry points and checks the deck of the resulting card.

## Review of the 1.2 candidate

The first build passed 308 unit tests and all 24 Atlas gesture runs. A separate review found several handoffs with incomplete information. The second pass follows a margin question through a rewrite, disk commit, reload and the front of a new card. It also checks a repeated workspace search inside a topic, the input method editor’s control of wiki completions and the card opened from a highlight while an earlier edit is saving. Test the old failure before accepting each fix. A Firefox map assertion used the former label of an unlink action. Check the accessible action and its visible note name together.

For Flow, confirm before leaving if the first answer still exists after the revision field is cleared. The next version of the export must preserve custom questions for unfinished sessions and make older readers decline an unsupported file.

## Protecting long-term writing

The review confirmed a real overwrite in Highlights. While a card edit waited for storage, reopening the card showed its previous answer. The reference actions now check the latest in-memory record, while the queue itself still advances on commit. Rejected unlink, delayed edits and deletion followed by Back are covered.

Flow now preserves the learner’s own question and supports a different cue for each idea from a single page. Old readers discard an unfamiliar field in an unfinished session, so format 7 uses the existing framed transport with an explicit new header only when needed. The 1.1 and early 1.2 parsers both refused this file before changing anything. They continued reading the ordinary and large compatible formats. IndexedDB version 4 preserves the existing blocks and keeps older clients from writing over a question.

A Firefox trial exposed a forced reload before a reflection title reached disk. Keep the leave warning and ask to resume an interrupted response only if the same fields and task are still present. Preserve a separate copy in New if the record has moved on. A tab-local copy is a second chance to save, subject to session storage availability and the browser dispatching the navigation event.

## Reading accuracy

The book finder compares normalized letters without moving the quoted text. Mixed typography, raw checkpoint offsets and mathematical notation have dedicated checks. Both the full-book scan and Find resolved the same EPUB glyphs in Chromium, Firefox and WebKit. The renderer now keeps target IDs on illustrations and follows delayed layout until deliberate scrolling. A page containing an OCR quotation that duplicates a printed caption uses the actual crop location. Ambiguous quotations no longer jump to a guessed first occurrence.

## One note across the four prototypes

The new guide makes the same promise on each entry path. The selected note should follow the header tabs, the illustrations and keys 1 to 4. The desktop view gives instructions. The phone view shows what is available for that note. Even when the last column is two screens down, the starting note should be identifiable on arrival. Previewing the original passage should leave the reading bookmark alone.

The reading reviewer reproduced a real timing gap with a densely drawn PDF. The text layer was selectable before the final chart had painted. A native selection now carries its original offsets immediately. A queued keyboard selection waits for its passage to appear. From a book or an existing highlight, use L to add a source to an existing note after checking it. The committed reference index and the history of that same note are the acceptance criteria.

The first release rehearsal at 4229d69 passed 343 unit tests. Three earlier builds, including both previous portable editions, upgraded with the network disconnected. A second independent pass identified interrupted changes that had just moved to a different field, such as a hidden Studio answer after revealing the sources. Exercise these transitions, protect unfinished questions and check repeated recovery before shipping.

## Primary library safeguards

Reviewing a real first morning exposed a handoff risk. A file can be a valid recovery copy and still omit book or diagram files that were unreadable in the damaged library. Before any restore, show what this specific file would replace, with counts of notes, reviews, images and boards, and offer an independent export of the current library. Keep the revision check on the final write and exercise a concurrent change. Make it easier to recognize which site and browser profile contain the current copy. A later check can remember the date of an exact byte comparison, without treating clicking Download as proof of a safe copy.

For short exact-answer practice, try an optional comparison of the two visible answers after a typed reveal. Keep grades manual and avoid presenting a text difference as a judgment about meaning. This work and the restore review are isolated from the 1.2 builds.

## Testing a fresh release

Two clean ZIP extractions reproduced the application and a 24-screen offline guide. The rehearsal upgraded three earlier installed editions offline with all 19,457 test attachment bytes intact. The new Firefox interruption suite passed. A WebKit run showed that a suggested Flow question can lose its text selection during Tab navigation. Reproduce the actual event order, keep native editing for existing user text, and check another frozen build before publishing.

For the next round, trace two longer-term uses of a primary library. First, follow someone reading several books who wants to know which passage to revisit next. Then, follow what happens to older cards and research boards after correcting an assertion. Select features based on real gaps in these paths. Preserve the quiet reading canvas, four clear ways to start and the keyboard controls.

## Download and practice without a server

Build 1.2 at 2726432 corrected the keyboard selection issue. The new case and the original passage-to-question sequence passed on three engines. Clean source installation passed 348 unit tests and reproduced the entire portable build. All three offline upgrades retained the original attachment bytes. The personal preview remains on 1.1 after its restart was blocked. Treat the portable download as the release.

A morning trial should take one file and open locally. Build an additional, offline, temporary edition from the same source. Keep its learning and reading features, separate all browser state from installed copies, refuse network access in the page, show the lifetime of its library at all times and make export easy. Prefer the portable server edition for a durable library. Verify the trial in several browser engines, including reopening it from disk, and move a real exported library into the durable version.

## Finding and checking connections

Follow one realistic case. A paper about thermal control can explain an older roasting mistake, even when the old note title contains none of the words in the paper. In Flow, offer related material after the revision and only on request. Show inspectable language, require a reason and keep the option to save without another link. Let readers search just one shelf when an entire library would exceed the result cap.

When material changes, help the learner compare a linked card with its current note. Accept each correction separately and leave the learning schedule intact. Check published Studio material against the source notes still linked, and keep the old version when repairing a missing citation. Review what happens when a Flow prompt changes mid-session.

## Handoff between the trial and the daily library

Two offline browser engines opened the single file and exported a real library into a fresh portable copy. After reopening and exporting, every byte matched. Native storage markers were unchanged. The managed Chromium policy here blocks local HTML, so exercise its installed edition over loopback. Review found that a draft alone can be lost before the first saved change. Check for unfinished drafts at the point of leaving the page and explain that they last only until reload. Document what browsers can and cannot guarantee.

Three narrow fixes for native menus are in review. Confirm the guide, Library filters and Short review controls at phone widths. Finish the passage selection and worker checks, then compare the same portable build across engines. Use a separate clean installation to check that the published source reproduces the application and that prior offline libraries can upgrade.

## Trial and named places

The temporary file built from fa2a488 is available with a tested transfer into the 1.2 app. Firefox and WebKit opened the same file with outside requests blocked. Each engine imported a new illustrated EPUB, a scanned PDF and twelve Anki cards. Both read all three test lines from the image. The trial guards a first draft before any other save. It stores topic names and passage details in memory, and stale history returns to the guide. All 75 measurements of native menus in Chromium and WebKit passed after three changes to vertical padding.

Search now finds the learner’s own names for places across books. The first Chromium rehearsal revisited 25.37% of an EPUB section without moving the 84% reading position, then chose to adopt the saved position. Another case used a passage from preview in Flow. Check those actions on other engines alongside the next release.

Independent review found two more continuity risks. Keep a changed Flow reference separate from the question originally answered, indicate when the citation changed and ask for review before publishing. In scheduled review, removing the last eligible missed card must preserve Undo and avoid offering an empty pass. Prioritize both before the next full rehearsal.

## Frozen 1.3 candidate and checks beyond first use

The 340-case browser suites started on the same application and test snapshot at 08e66cb. Targeted cases for earlier answers, edited Flow sources, bookmarks and missed cards passed on all three engines. The independent learner pass reproduced all six intended outcomes. The first WebKit run of the PDF notebook workflow reached a saved position, but its bookmark control still said Add. Investigate the transition and verify the visible control alongside the fractional position.

The two-sided guide traces one idea across four workspaces, then gives a compact keyboard reference. Both pages were rendered and checked. All three fonts are embedded. The six-page field guide remained byte-identical after sharing font code. The launcher and archive fixtures now cover both guides. Include them in clean releases.

Keep the production snapshot separate from exploratory work. Check the Studio toolbar on a short phone screen. Have an independent reviewer assess what happens to relationships and citations when ideas are retired or their titles reused. Explore how a learner returning to a book after a long break can reconstruct a claim before seeing its answer. Give priority to continuity within the current four modes.

## Bookmark and short-screen corrections

The WebKit miss arose when a narrower PDF admitted fewer whole pixels of scroll. A position can be less than a pixel off yet outside the prior fraction tolerance. A single matcher now checks the nearest unambiguous location for the button and the shortcut. Four unit cases cover short, long, tied and non-scrolling ranges. Each browser engine passed a stricter workflow with two jumps, less than a pixel of error and removal without a duplicate.

When the writer opened from the bottom of a board, shrinking its field left controls clipped in two engines. The writer now reserves space relative to the height remaining under the app bar and guide, and keeps space for controls when it scrolls into view. All three engines passed the full 320 × 568 exercise including visible controls, comparison and publication. Rebuild from this point for the 1.3 handoff while the full suites complete.

## Learning in an established library

An independent review found two title collisions. A rename could take another note’s references, and a returned note could have the right board pin while an outline reached its namesake. Keep one route for intentional repair. Preview the consequences of deleting a note, let the learner keep both ideas and explain their connection, and guard the same identities through recovery. An automatic merge could discard a citation, a schedule or an opposing board role.

Two learning design passes converged on a closed-book exercise. In Library, choose a book, write a fresh example, then check it against one saved note or highlight. Preview the original passage without changing reading progress. Let the learner make a correction with that citation or simply leave. The comparison is for reflection, with no automatic grades or invented answers. Exercise an unfamiliar book, a saved passage and the starter thermostat example before adoption.

## Links, history and a second attempt

The eight focused browser cases for note identity and board citations passed in Chromium, Firefox and WebKit. These cover a short phone screen, typeahead with more than a hundred notes, an interrupted save, a prior title reused by a different idea, a changed link behind identical text and board repairs. The corresponding five unit suites passed all 53 checks. Make the consequences of deletion visible and keep **Cancel** as the first keyboard action.

An independent reviewer found a risk in the first book exercise implementation. A second explanation could replace a submitted correction waiting for a successful disk write. Give each attempt a separate draft key. Keep Cancel distinct from finishing the exercise. Check recovery after a failed write and after a quoted passage or its source changes. Continue testing the frozen 1.3 archives independently of these changes.

## Paused 29 December 2026 at 19:40 UTC

The user requested a pause. No test or build jobs continue. The existing hosted preview remains at 1.1. Automatic approval review declined its restart because of possible exposure of private study files. Leave the preview alone. The public-facing downloads in the local release folder are unchanged. The portable app and source are 1.2. The temporary HTML trial is a separate early 1.3 build. Export a backup before leaving the trial.

The latest completed note and citation checkpoint is `dbe60bb`. The next commit stores an **unreleased** book exercise. Its 9 model tests and production build passed. Its four new browser tests have been written and enumerated, and have **not run**. The first layout received a keyboard and accessibility pass in Chromium. The subsequent fixes for failed writes, Cancel, stale links, mobile focus and returning to the exercise still need browser verification.

The frozen 1.3 portable candidate at `61cfdb2` is in `.cache/checkpoint-NUUL/release`. A clean install ran 404 unit tests and reproduced both archives. The standalone candidate `.cache/hand13.html` passed offline use, imports, OCR and backup transfer in Firefox and WebKit. The restored backup matched 418,012 bytes in Firefox and 417,976 bytes in WebKit. Release migration checks, a fresh tour and the rest of the browser gate remain pending. Do not replace the current downloads yet.

The earlier 340-case suites on `08e66cb` were interrupted on request. The logs in `.cache/ridge-*-test.log` show 189 passes in Chromium, 132 in Firefox and 121 in WebKit. WebKit reported two failures before interruption. The PDF bookmark fix at `d0ec9b4` subsequently passed stronger targeted checks in all three engines. **Start by reproducing the WebKit two-week journal failure** in `tests/integration/fortnight.pw.ts:85`. The Key fact → Missed choice remained unselected. The captured evidence is in `.cache/ridge-webkit-results/fortnight*`. Distinguish the three deliberate interruptions from failures.

Then run `tests/integration/book-recall.pw.ts` on the checkpoint. The local test configuration `.cache/readback.config.ts` uses the copied source and test files in `.cache/source-SX9A` and serves `.cache/window2`. Use a fresh build and app tests for fixes. Add proof of a changed citation in a second tab, an exact saved highlight, an exercise that loses its only source and a shelf selection below the fold. Update the reader and evidence guides. Run a clean three-engine gate, migration and offline checks before publishing new downloads.
