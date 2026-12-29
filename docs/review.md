# Independent review and verification

## Release priorities

The critical path starts with reading and ends with retrieving an idea. Check each step with real controls and persisted state, including a reload. Use a fresh browser context per test so failures and personal data stay isolated.

| Risk | Release check |
| --- | --- |
| Losing work | Save a note and a source. Reopen them after switching workspaces and reloading. Check failed imports, rapid edits, and recovery from backup. |
| Broken connections | Create a note link, follow its backlink, and find it on the map. Check references after renaming and removing an item. |
| Incorrect review history | Create a card from an idea, reveal and grade by keyboard, reload and check queue changes. Inspect repeated key events and undo. |
| Reader failures | Open real PDF and EPUB fixtures. Check page changes, selection, annotation and source return. Inspect handling of malformed or unsupported input. |
| Blocked input | Type shortcut letters, spaces, numbers and punctuation into text fields. Check Escape, focus return, and keyboard activation in dialogs. |
| Inaccessible layout | Inspect desktop and phone widths, light and dark variants if available, zoom, reduced motion, and automated accessibility findings. |
| Unusable first run | Try every prototype from a new session, then check navigation with a sparse library. Capture unexpected runtime errors. |

## Running the checks

Run `npx playwright test` from the project root. The runner starts a separate Vite process on 127.0.0.1 port 4180 and stops it after the suite. It uses system Chromium at `/usr/bin/chromium` when present. A different executable can be set with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, or install the Playwright browser with `npx playwright install chromium`.

Use `npx playwright test --workers=1` to isolate timing problems. Failure screenshots and traces are written to `test-results/`. Use synthetic test data, since those files may contain any text displayed during a failed test. The `.pw.ts` suffix keeps browser tests separate from unit tests.

## Status

Test harness prepared. Implementation review and browser verification are pending.
