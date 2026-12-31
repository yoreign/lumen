# Move notes with Markdown

Open **Settings → Backups → Import or export Markdown** and choose **Export Markdown**. The ZIP contains one UTF-8 file per main or fleeting note. Each book with highlights or page comments gets one reference note with the entries in reading order. The ZIP omits deleted entries and edit history.

To bring notes into Lumen, unzip the archive and use **Choose notes** to select the files. Review each title and note type, then select **Import notes**. Files without Lumen metadata become main notes. A reference note in Markdown has no link to a book. It imports as a **filed fleeting note** so you can read or edit it without adding it to your Inbox. Use a [full backup](backup.md) to keep the original book and live passage links.

Select related files together when possible. A batch accepts up to 2,000 `.md` or `.markdown` files, up to 1 MiB each and 24 MiB total. The filename without its extension becomes the title. Lumen skips existing titles and takes only the first of any repeated names, ignoring case and surrounding spaces. The original files stay unchanged.

## Connections

- Write `[[Rainfall]]` to link to a note titled “Rainfall”. This works with existing notes and files in the same batch, in any order. A missing target stays as text until a matching note exists.
- Exported filenames use safe characters and may be shortened or numbered. Lumen updates references in the export to match. For example, “Heat: transfer” becomes `Heat- transfer.md`.
- **Continues from** records a main note’s original placement. Import both main notes together, or import the earlier main note first. Lumen assigns branching IDs in the destination library. A missing parent leaves a readable link.
- Manual links appear under **Linked notes**. Labels and explanations appear under **Why these notes connect**. The optional `lumen-links-v1` field in the YAML header identifies these generated lists. When the lists are intact, Lumen restores manual links and editable descriptions to matching notes. Inline links remain inline. Removing the last reference also removes its label.
- You can edit the main text in another app. If you edit a generated list or append material after it, Lumen keeps the lists as ordinary Markdown. Older exports without the field also keep their lists as text.
- If a destination is missing, its entry and explanation stay in the note body. Importing the destination later activates the wiki link. To keep the explanation editable on the map, import both notes together or bring in the destination first.

A main note with several sources or inline citations keeps its numbered **Sources** list. Quotations and book references become readable block quotes. Brackets in quotations and descriptions are escaped so they cannot add unintended wiki links. The main text keeps its Markdown. Lumen reads topic tags from its own header and leaves unfamiliar front matter in the body.

Use **Settings → Backups → Export backup** to preserve the whole library, including books, exact citation jumps, note history, map positions, boards, flashcards and schedules. Keep both exports private because they can include your writing and quoted material.

## Recall questions

A question from Flow or **Add question** in the note editor travels in the `lumen-question` field of the exported Markdown file. Lumen reads this field in its own front matter. It keeps the answer in the body and treats any brackets in the question as literal text. The book’s Markdown reading log also prints each saved question beside its note.
