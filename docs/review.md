# Independent review and verification

## Lumen 2.1.2 • Moonlight, note entry and flashcards

The packaged app and browser tests use [`1b3de7f`](https://github.com/yoreign/lumen/commit/1b3de7f6e8225a341e1d9f67408165e923a33a57). All 611 tracked files matched a clean GitHub checkout. The browser runs use the compiled app and tests from the two extracted ZIPs with disposable profiles on Linux. Playwright 1.66.1 runs 467 cases from 118 files in each browser with one worker per browser. Each case has a 135-second limit and each assertion has 20 seconds unless a test sets its own.

| Check | Result |
| --- | --- |
| Unit tests | 633 passed in 80 files |
| Packaging and setup | Eight passed |
| Chromium | 467 passed |
| Firefox | 466 passed. One Chromium-specific test skipped. |
| WebKit | 466 passed. One Chromium-specific test skipped. |

All three case lists matched. The final browser runs recorded 1,399 passes and zero failures. The two exclusions concern a single test that intercepts a worker request to simulate a missing OCR model. Chromium ran that test. All three engines exercised the offline scanner and scanned-page citations.

Each browser checked ten screens with axe in Day, Night and Moonlight. The scans found no serious or critical violations under the tested WCAG 2.0 and 2.1 rules. These scans do not establish full accessibility conformance.

During testing of 2.1.1, the WebKit Flow exercise exposed a problem with entering a question and a note in quick succession. A pending focus change could put the next words in the question field after the writer had already moved on. Accepting an inline link could similarly pull typing back from the title into the body.

The same issue affected typing on the back of a suggested card. Both editors now set focus during the form update. The new tests switch fields before the browser repaints, type into the active field and check both values. They also cover reopening a note, removing and adding a question again, and accepting a link before existing text. Existing notes and cards keep their content.

The three new checks and the original Flow case passed in Chromium, Firefox and WebKit. The Node.js 24.22.3 and Python 3.12.14 servers each served 391 matching responses at `127.0.0.1:4173`.

A fresh install with the lockfile from [GitHub](https://github.com/yoreign/lumen) and an independent build from the extracted kit reproduced the application and trial byte for byte. Both builds used the npm cache on Linux with Node.js 24.22.3. The kit also reproduced the contents of all three ZIPs with installation scripts disabled. The [local setup checks](local-codex.md) passed against the port in use by each test server.

Chromium upgraded offline directly from each of 2.0, 2.1.0 and 2.1.1. All 16 notes and 19,457 bytes of attachments matched in every profile. The original Night preference, the Moonlight launch link and the reader all worked while disconnected.

Firefox and WebKit completed the single-file trial offline, including illustrated EPUBs, English text recognition on scanned pages, Anki import, the local model, paired practice, writing and review. After transfer to the local edition, all 665,299 backup bytes matched in Firefox and 559,515 matched in WebKit. A card opened its original scan on page three. The native storage checks found no changes from the trial.

This environment restricts local HTML files in managed Chromium. The Windows and macOS launchers were not exercised on native systems. These results cover example libraries in clean browser profiles. They cannot tell which version an existing browser has cached.

## Lumen 2.1.1 • Moonlight and local setup

The 2.1.1 build and browser suite used [`5f29615`](https://github.com/yoreign/lumen/commit/5f296155267f5392e65a028b2392c346a7a36577). A separate GitHub checkout matched all 610 project files in the Codex kit. The local app ran from the extracted portable ZIP. The tests ran from the matching source ZIP on Linux with Node.js 24.22.3 and Playwright 1.66.1.

The 2.1.1 full run recorded 464 passes in Chromium, 463 in Firefox and 462 in WebKit. Firefox and WebKit each skipped one Chromium-specific worker interception test. WebKit also failed the Flow scenario that revealed the field focus issue fixed in 2.1.2.

WebKit caught a contrast problem in 2.1.0. The Night review card and its answer both started at 35% opacity. Pausing the two animations on their first frame reproduced the issue. Version 2.1.1 keeps text fully opaque while the card moves. The paused-frame regression and the original Night scan passed in WebKit.

| Check | Result |
| --- | --- |
| Unit and algorithm tests | 633 passed in 80 files |
| Packaging and preflight | Eight passed, including busy ports, restart, stale servers and missing assets |
| Local servers | Node.js 24.22.3 and Python 3.12.14 each served 391 matching responses on `127.0.0.1:4173` |
| Offline updates | 2.0 and 2.1.0 each upgraded directly to 2.1.1 in Chromium |
| Trial and restore | Firefox and WebKit both completed the offline study exercise and restored a trial library in the local app |
| Visual review | 15 Desk widths from 320 to 1,780 pixels. The guide passed seven widths, 48 embedded images, keyboard controls and five automated accessibility checks. |

Each browser uses a separate loopback address, one worker and disposable profiles. The limits are 135 seconds per case and 20 seconds per assertion unless a test sets its own. The keyboard and reader checks cover the launch link, choice persistence, two tabs, manual reading colors and narrow controls. The accessibility scans look for serious and critical axe findings on ten screens in each of Day, Night and Moonlight. These automated checks cover a subset of accessibility needs.

An earlier Firefox run on 2.1.0 left the editor visible after a return to evidence at 320 × 360. That run had no event trace, so its cause is unresolved. On 2.1.1, 12 instrumented repeats in Day and Moonlight restored the exact scroll position. A [stricter Studio test](../tests/integration/studio-mobile.pw.ts) now verifies the return button is clear of the toolbar and checks focus after both taps. All three Studio layout checks passed separately in each browser.

Both Chromium upgrades kept the old Night preference and all 16 notes, including one saved during the update. All 19,457 bytes of attachments matched. Opening the Moonlight link after disconnecting loaded the new artwork and reading surface. Both offline trials covered the local model, illustrated EPUB, PDF recognition, Anki import, paired practice and writing. Every exported byte matched after restore and reload. A card opened the original scan on page three.

Each server returned the same 388 app files, service worker, root page and Moonlight link as the kit. The [setup checks](local-codex.md) confirmed the running build in both the Git checkout and the kit. The clean source builds used a populated npm cache. The kit build also disabled installation scripts with `npm ci --offline --engine-strict --ignore-scripts`. It reproduced all three archives’ contents, the compiled app and the single-file trial. The portable edition needs no package installation.

The tests used example data. A test server cannot tell which build a learner’s browser has cached. Native Windows and macOS launchers were not run on those operating systems. The managed Chromium environment restricts local HTML files, so the standalone file checks used Firefox and WebKit.

## Lumen 2.0 • 30 December 2026

The application and checks are frozen at `d564cb9`. The reference run uses a Linux workspace with Node.js 24.22.3 and Playwright 1.66.1. Each engine opens a separate loopback address with disposable profiles. The app comes from the extracted portable edition and the tests come from the corresponding source archive. The release runs use one worker per engine with a 135-second case limit and a 20-second assertion limit unless a test sets its own. Traces are off. The normal development defaults are in [Playwright configuration](../playwright.config.ts).

| Check | Result |
| --- | --- |
| Unit and algorithm tests | 633 passed in 80 files with one worker |
| Chromium | 456 passed |
| Firefox | 455 passed. One Chromium-only worker interception skipped. |
| WebKit | 455 passed. One Chromium-only worker interception skipped. |
| Portable launchers and archives | Four passed, including clean start, occupied port and restart with Node.js and Python |
| Standalone trial | The printed exercise and a personal library passed offline in Firefox and WebKit |
| Transfer to persistent storage | In each browser, every backup byte matched after restore and reload. A card made from the scan opened its original PDF on page three. |
| Offline update | Both 1.2 and 1.3 upgraded directly in Chromium. All 16 notes and 19,457 attachment bytes survived in each profile. |
| Visual guide | 24 desktop and phone images, seven display widths, keyboard navigation and three automated accessibility checks passed |
| Rebuild | A cache-only clean install from the downloaded source reproduced the trial, compiled app and contents of both archives |

The same 456 cases ran from 117 files in each engine. The final runs recorded 1,366 passes and no failures. The only exclusions involve intercepting a dedicated worker request to simulate a missing OCR model. All three engines ran the offline scan, corrected citation and cropped card exercises. The earlier phone help assertion still expected the old highlight caption. The current test checks the visible wording and its H key together.

This was a software release test with example material. It covers neither a live classroom nor long-term retention in learners. The [method notes](method.md) distinguish the reading and writing design from the evidence for learning techniques. The [model checks](models.md) use the shipped local weights. The optional generative browser API was simulated. This environment could open the trial as a local file in Firefox and WebKit. It restricts local files in managed Chromium.

## Release priorities

The critical path starts with reading and ends with retrieving an idea. Check each step with real controls and persisted state, including a reload. Use a fresh browser context per test so failures and personal data stay isolated.

| Risk | Release check |
| --- | --- |
| Losing work | Save a note and a source. Reopen them after switching workspaces and reloading. Check failed imports, rapid edits, and recovery from backup. |
| Offline use | Enable offline access, disconnect the browser, reload from its service worker, read an EPUB, import a PDF, and review a card. Check the grade and book after a second reload. |
| Interrupted editing | Dismiss a note and a card with Escape. After refresh, resume each from New. Check that both Save and Cancel clear the corresponding draft. |
| Broken connections | Create a note link, follow its backlink, and find it on the map. Check references after renaming and removing an item. |
| Incorrect review history | Create a card from an idea, reveal and grade by keyboard, reload and check queue changes. Inspect repeated key events and undo. |
| Reader failures | Open real PDF and EPUB fixtures. Check page changes, selection, annotation and source return. Inspect handling of malformed or unsupported input. |
| Blocked input | Type shortcut letters, spaces, numbers and punctuation into text fields. Check Escape, focus return, and keyboard activation in dialogs. |
| Inaccessible layout | Inspect desktop and phone widths, light and dark variants if available, zoom, reduced motion, and automated accessibility findings. |
| Unusable first run | Try all four workspaces from a new session, then check navigation with a sparse library. Capture unexpected runtime errors. |

## Running the checks

Run `npm run e2e` from the project root. The runner builds an isolated production copy in `.cache/reviewer/`, serves it on 127.0.0.1 port 4180, and stops it after the suite. This keeps hot reloads out of test results. It uses system Chromium at `/usr/bin/chromium` when present. A different executable can be set with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, or install the Playwright browser with `npx playwright install chromium`.

Tests run serially by default. For a targeted rerun, use a command such as `npx playwright test storage.pw`. Failure screenshots and traces are written to `test-results/`. Use synthetic test data, since those files may contain any text displayed during a failed test. The `.pw.ts` suffix keeps browser tests separate from unit tests.

To check the other engines, install them with `npx playwright install firefox webkit` and use `LUMEN_BROWSER=firefox npm run test:browser` or `LUMEN_BROWSER=webkit npm run test:browser` in a POSIX shell. They each get an isolated directory and port. Run `npm test` for the unit and algorithm checks.

## Rehearsing Lumen 2.0

- Start the [guided example](try-lumen.md) and [repeat the exercise](usability.md) with a different source. Check the exact citation, direction of the relationship, selected pair and schedule when switching views.
- Run `npx playwright test captures.pw highlight-actions.pw reader-picker.pw` to exercise margin notes and the passage controls. The checks download and inspect the saved library, including the text offsets of the selected excerpt.
- Run `npx playwright test book-recall.pw shelves.pw` to interrupt a correction, remove a selected citation and return to a sorted library with the original book in view.
- Run `npx playwright test map-links.pw map-writing.pw outline-links.pw studio-card.pw blind-studio.pw` to follow a link into Flow, write using the same outline, withhold the evidence during retrieval and create a concise review answer.
- Use `node --test tests/portable.mjs` for launcher checks. Follow the [trial checks](trial.md) for the standalone edition and the transfer to a persistent library. The [model notes](models.md) explain the offline ranking evaluation and the difference between a working local model and an optional browser capability.

## Earlier review findings

- Returning to a book on a long shelf focused the correct title while the visible area jumped back to the start. The library now reveals the selected book and its actions after navigation while respecting later focus changes.
- Solo recall once displayed a title that could reveal the entire claim. A title is now an optional hint. Studio keeps the current heading with its step when a writer returns to the outline.

- The new-note shortcut typed the letter N into the title field. The new-item menu also highlighted a second option while activating the first. Both paths now have keyboard checks.
- A second tab could have a conflicting view of the same library. The storage tests verify a conflict warning, recovery export, and that the first tab keeps its saved edits.
- Flow could write a blank identifier after switching back to “No second note”. The regression test downloads and parses an actual session backup after this sequence.
- A backlink could reappear as a suggested connection. Both manual Atlas connections and inline wiki links exercise this edge.
- The map preview had a visible label that differed from its accessible name. The day and night checks cover ten study screens.

## Reproducing targeted checks

| Command | Workflows |
| --- | --- |
| `npx playwright test atlas.pw flow.pw` | Map layout, touch navigation, shortest paths, reflection and active-session backup |
| `npx playwright test navigation.pw notes.pw` | Keyboard routes, palette behavior, page widths, accessibility, links and renames |
| `npx playwright test recovery.pw storage.pw` | Drafts, offline reload, exports, conflicting tabs and local database upgrade |
| `npx playwright test recall.pw review.pw` | Deck operations, answer input, repeat prevention, grading, scheduling and undo |
| `npx playwright test reader.pw` | EPUB and PDF fixtures, selected passages, reading positions and derived notes and cards |

## Verification scope

Browser checks use fresh Playwright contexts and synthetic materials. Responsive checks use emulated widths and touch events. The Atlas pen test uses browser pointer capture and simulates a stylus release between sampled moves. The offline check relies on service workers at a secure origin or browser-trusted loopback address. It changes connectivity for a single test context. Automated accessibility tests cover serious and critical issues detected by axe’s WCAG 2.0 and 2.1 A/AA rules on the scanned pages. Physical touch devices and pens, assistive technology and branded browsers on the target operating system still need manual evaluation.
