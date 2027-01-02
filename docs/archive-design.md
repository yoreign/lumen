# Keeping large libraries portable

Lumen 2.4 reads `.lumen` formats 1 through 10. Full and recovery exports choose a compatible format for the records they contain. Books and card images follow the metadata and have separate size limits. Keep several copies private. The file is unencrypted and CRC-32 detects accidental damage.

| Contents | Export format |
| --- | --- |
| Joined passages, underline styles or green, red and blue color values, including in history and recovery copies | 10 |
| Ordered sources, entry links, flags, related flashcards, main note placement, structure note visibility or deleted reference entries | 9 |
| An explicit note type, filing decision or named map, including note fields in history | 8 |
| A custom question in an unfinished Flow session, with no later fields | 7 |
| Other records above **128 MiB of UTF-8 JSON** | 6 |
| Other records up to and including 128 MiB | 2–5, depending on the saved fields |

The database has its own [upgrade rules](database-upgrade.md). Restoring a file on another computer requires a release that supports the file's format.

## Why the format grows

Six permitted 23 MiB Markdown imports can exceed the old limit. An import budget alone cannot reserve space for future writing and reviews. A synthetic review with two UUIDs, deck “Mathematics” and a 13-digit timestamp encoded to 178 bytes. By arithmetic, 100,000 such reviews occupy 17.07 MiB with delimiters.

The writer validates one record at a time and groups normalized JSON fragments. It counts escaped UTF-8 bytes and checks each emitted Blob's size. The same payloads can form a single JSON document or a series of frames. The legacy reader parses one JSON document, then replaces its records with validated rows in place. Formats 6 through 10 decode one frame at a time.

## Format 6

1. Write `LUMEN-6\n`, then a big-endian uint32 frame count.
2. Each frame contains a one-byte field code, uint32 row count, uint32 payload length and the UTF-8 payload. Codes 0–12 follow this fixed order — sizes, books, notes, cards, logs, highlights, positions, comparison, forecast, dailyNew, noteHistory, boards, flow.
3. Join list elements or position object members with commas, omitting the surrounding brackets or braces. A scalar or saved session uses one complete JSON value. Required fields 0–6 must appear. Preserve an empty collection with one zero-row, zero-byte frame. Split collections into consecutive nonempty frames. Omit absent optional fields. A null daily limit is an explicit value.
4. Append original books in order, then distinct card images in first-use order. Sizes follow that order. Append a big-endian CRC-32 of all preceding bytes. Validate records, cross-frame IDs, file coverage, content signatures and the checksum before offering replacement.

## Format 7

A custom question for a future review belongs to an unfinished Flow session until the user publishes the note. Saving `flow.laterQuestion`, including an intentionally cleared question, requires format 7 or later. The `LUMEN-7\n` header uses the frames and checksum from format 6 even for a small library. The reader rejects earlier headers carrying this field.

## Format 8

The `LUMEN-8\n` header keeps the same framing, field codes and checksum. It takes priority over format 7. Earlier readers decline the file before replacing any data. Lumen 2.0 rejects these fields under an earlier header, even with a valid checksum.

- A note can have a `role` of `fleeting`, `reference` or `main`, and a Boolean `filed` flag. Explicit `main` and `false` values count. The same rules apply to notes in edit and deletion history.
- A named map lives in its Studio board's `structure`. It has a `kind` of `hub` or `train`, an optional premise of up to 4,000 characters and at most 500 ordered steps. Each step has a unique note ID within the map and an optional reason of up to 2,000 characters.
- Step levels are integers from 0 to 5. An omitted level means 0. The first step starts at 0 and each step can descend at most one level deeper than its predecessor. A missing note keeps its place by ID so restoring the original note can reconnect it.

Map practice draws on the saved flashcards and review history. A saved Flow connection uses the existing note, link and card records. The unsaved pair response lives in a [tab draft](backup.md).

## Format 9

The `LUMEN-9\n` header keeps the framing and checksum of version 6. Field 13 adds the optional `deletedEntries` list after Flow. A deleted reference entry keeps its final writing, locator, original book title when available, optional highlight and deletion time. This list is separate from the 50 most recent note edits. It remains in full backups until the reader clears the recovery copies.

- A main note can have an ordered `sources` list. Its `source` mirrors the first item. Inline numbers refer to positions in that list. A locator can carry a stable `entryId` in notes, flashcards, Studio items or Flow.
- Explicit `flagged`, `cardIds`, `address` and `predecessor` fields require format 9 even in note history. Highlight visibility and entry identity also require this format. Addresses must be unique and a predecessor chain must reach a root without repeating a main note.
- An optional `showInConnections` belongs to a named map’s structure. The outline’s order and its visibility are independent of original main note placement.
- The main reader and the independent backup verifier reject records carrying new fields under an earlier header. Older Lumen clients cannot silently accept a partial restore.

## Limits and projection

The writer and framed reader allow 512 MiB of framed metadata, two million rows and 16,384 frames. Each frame holds up to 1,024 rows and 1 MiB. A single larger record may occupy up to 128 MiB. The framed reader bounds JSON nesting to 32 and structural punctuation outside strings to 65,536 per row before parsing. Large exported records pass the same check. Book files can be up to 256 MiB each. A saved card image can be up to 4 MiB.

`await estimateBackup(data)` scans a snapshot without opening files or building payload Blobs. It reports metadata bytes, row and file counts, projected version and the highest fraction used across metadata bytes, single-record bytes, rows and frames. Rows include size entries, positions and present singletons. Nine digits per file size make the estimate conservative near a threshold. On failure, check `error` first. Version is null and byte and row counts are unavailable. Request a scan for a bulk operation or Settings visit. It yields periodically but still visits every record.

A successful estimate cannot guarantee readable attachments, free disk or sufficient memory. Restore keeps both libraries until commit. Browsers without native Blob storage can need all file bytes in memory (`src/store.ts`).

## Verification

`npm test -- --maxWorkers=1 tests/archive.test.ts tests/structure-backup.test.ts tests/empty-backup.test.ts` checks boundaries, corruption, recovery, map and note history round trips, and byte comparisons after reopening a library. The tests use small thresholds for format 6 and valid checksums for malformed frames.

## Format 10

The header is `LUMEN-10\n`. Read the complete decimal version up to the newline before the frame count. The remaining frame layout, field codes, attachment order and CRC-32 follow format 9. An export only requires format 10 when it contains one or more of the new fields or color values.

- A joined source has two to 32 ordered, non-overlapping `parts` from one book. Each part contains the page or section number, start and end offsets in the original text and the exact selected quotation. The parent locator points to the first part. Its display quote joins the parts with a space, an ellipsis and a space. The offsets determine what gets painted, so ellipses in the original book remain ordinary text.
- An underline stores `style: "underline"` on the mark. A filled highlight omits the field. New color values are `green`, `red` and `blue`. Yellow and the older `mint` and `rose` values remain valid. Merely opening an older library leaves its saved marks intact.
- A mark and its reference entry share the same parts. Ordered citations, cards, Studio items, Flow, previous versions and deleted entries retain joined sources. An older header carrying these fields fails validation.
