# Keeping large libraries portable

Except for the unfinished session described below, an ordinary `.lumen` file uses the existing v2–5 format through **128 MiB of UTF-8 JSON**. Above that, full and recovery exports automatically switch to v6. Install the same or a newer Lumen release at the destination before restoring. Keep several unencrypted copies private. CRC-32 detects accidental damage.

## Why the format grows

Six permitted 23 MiB Markdown imports can exceed the old limit. An import budget alone cannot reserve space for future writing and reviews. A synthetic review with two UUIDs, deck “Mathematics” and a 13-digit timestamp encoded to 178 bytes. By arithmetic, 100,000 such reviews occupy 17.07 MiB with delimiters.

The writer validates one record at a time and groups normalized JSON fragments. It counts escaped UTF-8 bytes and checks each emitted Blob's size. The same payloads can form the old JSON or v6 frames. The legacy reader still parses one JSON document, then replaces its records with validated rows in place. The v6 reader decodes one frame at a time.

## Format 6

1. Write `LUMEN-6\n`, then a big-endian uint32 frame count.
2. Each frame contains a one-byte field code, uint32 row count, uint32 payload length and the UTF-8 payload. Codes 0–12 follow this fixed order — sizes, books, notes, cards, logs, highlights, positions, comparison, forecast, dailyNew, noteHistory, boards, flow.
3. Join list elements or position object members with commas, omitting the surrounding brackets or braces. A scalar or saved session uses one complete JSON value. Required fields 0–6 must appear. Preserve an empty collection with one zero-row, zero-byte frame. Split collections into consecutive nonempty frames. Omit absent optional fields. A null daily limit is an explicit value.
4. Append original books in order, then distinct card images in first-use order. Sizes follow that order. Append a big-endian CRC-32 of all preceding bytes. Validate records, cross-frame IDs, file coverage, content signatures and the checksum before offering replacement.

## Format 7

A custom question for a future review belongs to an unfinished Flow session until the user publishes the note. The export uses `LUMEN-7\n` followed by the same frames and checksum as format 6, including for small exports. Earlier releases used a schema that would discard this field on restore. They reject the new header before changing the library. The writer selects the previous compatible format again when this field is absent. The receiving app also rejects an older header carrying the new field.

## Limits and projection

The writer and v6 reader allow 512 MiB of framed metadata, two million rows and 16,384 frames. Each frame holds up to 1,024 rows and 1 MiB. A single larger record may occupy up to 128 MiB. The v6 reader bounds JSON nesting to 32 and structural punctuation outside strings to 65,536 per row before parsing. Large exported records pass the same check. Book and image bytes have separate limits.

`await estimateBackup(data)` scans a snapshot without opening files or building payload Blobs. It reports metadata bytes, row and file counts, projected version and the highest fraction used across metadata bytes, single-record bytes, rows and frames. Rows include size entries, positions and present singletons. Nine digits per file size make the estimate conservative near a threshold. On failure, check `error` first. Version is null and byte and row counts are unavailable. Request a scan for a bulk operation or Settings visit. It yields periodically but still visits every record.

A successful estimate cannot guarantee readable attachments, free disk or sufficient memory. Restore keeps both libraries until commit. Browsers without native Blob storage can need all file bytes in memory (`src/store.ts`).

## Verification

`npm test -- tests/archive.test.ts` narrows limits for deterministic boundary, corruption and recovery checks. Synthetic exports of all four ordinary versions also matched complete files from `23133a9` byte for byte. The tests use tiny thresholds for v6 and valid checksums for malformed frames.
