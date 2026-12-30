# Independent review and verification

## Lumen 2.1 • Moonlight and setup

The local app and trial code are frozen at `5465ab6`. The setup rehearsal used a clean extraction and disposable loopback addresses on Linux. A reviewer started the packaged servers with Node.js 24.22.3 and Python 3.12.14 and compared both responses against the kit. Each served 388 listed files, the service worker, the root page and the Moonlight link byte for byte. Neither exposed the source folder.

The 633 unit tests passed. Eight packaging and preflight tests covered both launchers, occupied ports, stale or incomplete copies and the combined kit. The 16 focused appearance, navigation and reader tests passed in each of Chromium, Firefox and WebKit. They include automated checks on ten surfaces in Day, Night and Moonlight. A separate visual review checked 15 Desk widths from 320 to 1,780 pixels.

The Chromium offline upgrade from 2.0 retained the previous Night selection and all 16 notes, including one made during the update. All 19,457 bytes of attachments matched. The Moonlight launch link, artwork and reader worked after disconnecting. A test on a temporary server cannot establish which version is cached in a learner’s own browser. Native Windows and macOS launcher behavior was not tested.

A fresh clone of [the public repository](https://github.com/yoreign/lumen) at `4fea9e1` built the same static files and standalone trial on Node 24.22.3 using the locked packages from the npm cache. Both the Git checkout and the extracted kit passed the local running check. The offline gallery passed seven screen widths, 48 embedded screenshots, keyboard controls and five automated accessibility scans.

For the second rebuild, the source folder came out of the combined ZIP. A clean installation with `npm ci --offline --engine-strict --ignore-scripts` followed by `npm run release` and `npm run trial` reproduced all three archives’ contents, the compiled application and the standalone trial. A populated npm cache made the offline source installation possible. The prebuilt local edition skips that step entirely.

Firefox and WebKit each opened the downloaded trial offline. The full exercise, local model, EPUB illustrations, PDF recognition, Anki import and backup transfer passed. Every exported byte matched after restore and reload in the local edition. The test ran in disposable profiles and checked native browser storage for unexpected changes. This environment restricts opening local files in managed Chromium.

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
