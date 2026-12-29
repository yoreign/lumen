# Anki deck compatibility

Follow the [card transfer guide](cards.md#move-cards-between-lumen-and-anki) to import one trusted `.apkg` at a time. Keep the original deck. Lumen creates independent text cards. It leaves Anki’s notes, templates, media, tags, deck settings and scheduling data in the source package.

## Check the preview

The source count is the number of card rows in the deck. A single Anki note may have generated several cards. Subtract the skipped cards and exact duplicates to get the number ready to import. Review a few examples before confirming. Each preview shows up to 170 characters on either side and 100 characters of the deck name. These preview limits do not shorten the imported text.

| Source | Result |
| --- | --- |
| Basic | One prompt and answer. |
| Basic with a reversed card | An existing reverse card becomes a separate prompt with the two sides swapped. |
| Basic with an optional reverse | The reverse imports when the flag is set and the corresponding card exists. |
| Basic with typed answer | Use **T** to type during review. Grading remains manual. |
| Simple Cloze | Each existing cloze card hides its own group and reveals the full sentence. When supplied, the extra field follows the answer. |

For example, `A triangle has {{c1::three}} sides and {{c2::three::count}} corners.` can produce these two prompts.

- A triangle has […] sides and three corners.
- A triangle has three sides and [count] corners.

If both deletions use `c1`, one prompt hides both terms. Nested deletions, unmatched gaps and gaps without a meaningful cue are skipped.

## Recover skipped content

- **Media.** Recreate an image question with **Add image**. Audio, embedded objects, image occlusions and media-based LaTeX are outside package import. Turning off media during export reduces file size. A card still referencing an image or sound is skipped.
- **Unsupported layout or formatting.** The importer recognizes stock English field names and card layouts. It decodes HTML entities once, preserves common paragraph and line breaks and removes simple emphasis. It skips custom templates, embedded scripts and unsupported markup. In Anki, convert a copy of those notes to Basic or export the intended questions and answers as tab-separated text.
- **Incomplete or oversized.** Check both card sides and the deck name in Anki. Export smaller batches if the reader reports a limit or times out.

## File handling and limits

Only select packages you trust. The local reader checks root ZIP entries in this order, `collection.anki21b`, `collection.anki21` and `collection.anki2`. A newer collection that cannot be opened stops the import. This keeps an obsolete compatibility notice out of your deck. The tested formats are Anki 26.11 modern and legacy exports and genanki 0.13.1 Basic exports, using collection schema 18 or 11. Full `.colpkg` collections, encrypted archives, split ZIP files and ZIP64 are unsupported.

A dedicated worker opens a private in-memory SQLite copy for read-only queries. It never writes archive paths to disk, renders HTML, runs template scripts or requests referenced media. Closing the transfer panel stops the worker. No study data changes until you confirm. The browser fetches the packaged reader on first use. Enable offline access in Settings before disconnecting.

| Limit | Maximum |
| --- | --- |
| Package | 16 MiB, 4,096 entries |
| Expanded collection | 24 MiB |
| Modern compression | One Zstandard frame, 8 MiB history window and 1,024 blocks |
| Card rows | 10,000 |
| Combined note fields | 32,768 characters |
| Deck name | 512 characters |
| Imported text | 8 MiB of UTF-8 |
| Worker lifetime | 20 seconds |

SQLite also has limits on memory, row size and query work. Large or unusual metadata can exceed these limits. Try a smaller export, a legacy deck package or plain text.

## Distribution

The local reader uses [SQLite WebAssembly](https://sqlite.org/wasm/), fflate, fzstd and character-entities. See [third-party notices](../THIRD-PARTY.txt) for their licenses. The SQLite WebAssembly bundle retains its [Emscripten notice](https://emscripten.org/docs/introducing_emscripten/emscripten_license.html). Anki and genanki were used only to generate original QA fixtures. Neither application is required to run Lumen.
