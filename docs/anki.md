# Anki deck compatibility

Open **Flashcards → Import or export flashcards → Choose file**. Select one trusted `.apkg` and keep the original. [Flashcard transfer](cards.md#move-flashcards-between-lumen-and-anki) creates new text flashcards. Lumen leaves Anki’s templates, media, tags, deck settings and schedule in the source package.

**Import** leaves existing flashcards and grades untouched. Exact matches on deck, front and back are skipped. Your [daily plan](cards.md#set-a-daily-pace) controls how many new questions enter scheduled review. To move your Lumen library with sources, images and review history, use [Export backup](backup.md).

## Check the preview

The source count includes every flashcard in the deck. A single Anki note may generate several. Check the skipped items and duplicates, then review a few examples. Each preview shows up to 170 characters per side and 100 characters of the deck name. Lumen imports the full supported text.

| Source                         | Result                                                                                                                              |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Basic                          | One prompt and answer.                                                                                                              |
| Basic with a reversed card     | An existing reverse flashcard becomes a separate prompt with the two sides swapped.                                                 |
| Basic with an optional reverse | The reverse imports when the flag is set and the corresponding flashcard exists.                                                    |
| Basic with typed answer        | Use **T** to type during review. Grading remains manual.                                                                            |
| Simple Cloze                   | Each existing cloze flashcard hides its own group and reveals the full sentence. When supplied, the extra field follows the answer. |

For example, `A triangle has {{c1::three}} sides and {{c2::three::count}} corners.` can produce these two prompts.

- A triangle has […] sides and three corners.
- A triangle has three sides and [count] corners.

If both deletions use `c1`, one prompt hides both terms. Nested deletions, unmatched gaps and gaps without a meaningful cue are skipped.

## Recover skipped content

- **Media.** Recreate an image question with **Add image**. Audio, embedded objects, image occlusions and media-based LaTeX are outside package import. Turning off media during export reduces file size. References to missing images or sounds can still cause the importer to skip a flashcard.
- **Unsupported layout or formatting.** The importer recognizes stock English field names and card layouts. It decodes HTML entities once, preserves common paragraph and line breaks and removes simple emphasis. It skips custom templates, embedded scripts and unsupported markup. In Anki, convert a copy of those notes to Basic or export the intended questions and answers as tab-separated text.
- **Incomplete or oversized.** Check both sides and the deck name in Anki. Export smaller batches if the reader reports a limit or times out.

## File handling and limits

Only select packages you trust. The local reader checks root ZIP entries in this order, `collection.anki21b`, `collection.anki21` and `collection.anki2`. A newer collection that cannot be opened stops the import. This keeps an obsolete compatibility notice out of your deck. The tested formats are Anki 26.11 modern and legacy exports and genanki 0.13.1 Basic exports, using collection schema 18 or 11. Full `.colpkg` collections, encrypted archives, split ZIP files and ZIP64 are unsupported.

A dedicated worker opens a private in-memory SQLite copy for read-only queries. It never writes archive paths to disk, renders HTML, runs template scripts or requests referenced media. Closing the transfer panel stops the worker. No study data changes until you confirm. The browser fetches the packaged reader on first use. Enable offline access in Settings before disconnecting.

| Limit                | Maximum                                                    |
| -------------------- | ---------------------------------------------------------- |
| Package              | 16 MiB, 4,096 entries                                      |
| Expanded collection  | 24 MiB                                                     |
| Modern compression   | One Zstandard frame, 8 MiB history window and 1,024 blocks |
| Flashcards           | 10,000                                                     |
| Combined note fields | 32,768 characters                                          |
| Deck name            | 512 characters                                             |
| Imported text        | 8 MiB of UTF-8                                             |
| Worker lifetime      | 20 seconds                                                 |

SQLite also has limits on memory, row size and query work. Large or unusual metadata can exceed these limits. Try a smaller export, a legacy deck package or plain text.

## Distribution

The local reader uses [SQLite WebAssembly](https://sqlite.org/wasm/), fflate, fzstd and character-entities. See [third-party notices](../THIRD-PARTY.txt) for their licenses. The SQLite WebAssembly bundle retains its [Emscripten notice](https://emscripten.org/docs/introducing_emscripten/emscripten_license.html). Anki and genanki were used only to generate original QA fixtures. Neither application is required to run Lumen.
