# Move notes with Markdown

In **Notes**, open **Import or export Markdown**. **Export Markdown** downloads a ZIP with one UTF-8 file per note in the Notes folder. To bring notes into Lumen, unzip the archive and use **Choose notes** to select the files. Review the titles and select **Import notes**.

Select related files together when possible. A batch accepts up to 2,000 `.md` or `.markdown` files, up to 1 MiB each and 24 MiB total. The filename without its extension becomes the title. Lumen skips existing titles and takes only the first of any repeated names, ignoring case and surrounding spaces. The original files stay unchanged.

## Connections

- Write `[[Rainfall]]` to link to a note titled “Rainfall”. This works with existing notes and files in the same batch, in any order. A missing target stays as text until a matching note exists.
- Exported filenames use safe characters and may be shortened or numbered. Lumen updates references in the export to match. For example, “Heat: transfer” becomes `Heat- transfer.md`.
- Manual links appear under **Linked notes**. Labels and explanations appear under **Why these notes connect**. The optional `lumen-links-v1` field in the YAML header identifies these generated lists. When the lists are intact, Lumen restores manual links and editable descriptions to matching notes. Inline links remain inline. Removing the last reference also removes its label.
- You can edit the main text in another app. If you edit a generated list or append material after it, Lumen keeps the lists as ordinary Markdown. Older exports without the field also keep their lists as text.
- If a destination is missing, its entry and explanation stay in the note body. Importing the destination later activates the wiki link. To keep the explanation editable on the map, import both notes together or bring in the destination first.

Quotations and book references become readable block quotes. Brackets in quotations and descriptions are escaped so they cannot add unintended wiki links. The main text keeps its Markdown. Lumen reads topic tags from its own header and leaves unfamiliar front matter in the body.

Use **Settings → Export backup** to preserve the whole library, including books, exact citation jumps, note history, map positions, boards, cards and schedules. Keep both exports private because they can include your writing and quoted material.

## Recall questions

A question from Flow or **Add question** in the note editor travels in the `lumen-question` field of the exported Markdown file. Lumen reads this field in its own front matter. It keeps the answer in the body and treats any brackets in the question as literal text. The book’s Markdown reading log also prints each saved question beside its note.
