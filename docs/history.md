# Saved changes and unfinished drafts

## Your current tab

Press **Esc** to put aside a note or card. A number on **New** shows how many drafts you can reopen in this tab. Choose **New → Resume note** or **Resume card** and check the title. You can also search for it with **Ctrl/⌘ + K**. **Cancel** discards the current edit.

When you save, wait for **Note saved** or **Card saved** before closing the tab. If a reload interrupts a save, check the library first. If the edit is absent, reopen the draft in the same tab. Drafts are separate from the saved library, its backups and other tabs. If your browser blocks session storage or runs out of space, a draft may be lost on reload.

## Before deleting an idea

Choose **Delete note** to see which connections, card links and Studio boards depend on it. Check for any active Flow session or one-day check too. **Cancel** has keyboard focus. To keep two overlapping ideas, choose **Keep both and link to another note**. You can then explain where the two accounts agree or differ. [Link two notes](linked-ideas.md#link-two-existing-notes) describes the same action from Notes.

Deleting a note leaves the cards and their schedules in place. A reference written as `[[a title]]` stays in the text. Reusing that title can redirect the reference. When a published synthesis loses a citation, return to its board to review the source and save a corrected version.

## Saved versions

Open **Note history** from the note toolbar to see its earlier versions. For the whole library, choose **Settings → Note history**, or press **Ctrl K** (**⌘ K** on Mac) and search for **Note history**.

- **This note** follows an idea through renames.
- **All changes** shows recent edits and deletions across the library, newest first.
- **Deleted notes** shows the final saved version of each note that is still deleted. To recover an earlier version, look in **All changes**.

Press **/** to search by title, body, tag, quoted passage or link explanation. From search, press **Enter** or **↓** to focus the first match. Use **J** and **K** to browse the results. Press **Tab** to reach the scrollable preview and its actions. The preview shows saved text, including Markdown and wiki links, along with the source quote and manual connections.

## Choose what to recover

**Restore version** replaces the open note’s contents and saves the current version in history. The note keeps its pin, creation date and identity. If another note has taken the old title, Lumen keeps the current title. Review the proposed name before confirming. You can undo the restore by restoring the version it just replaced.

**Restore note** recovers a deleted note with its original identity, pin and map position. It reconnects surviving manual links in either direction and any of its cards that are still unlinked. Cards keep their current review schedules. If the old title is in use, Lumen adds “(restored)” or a numbered suffix. Live wiki links follow titles. A new snapshot also records which note each wiki link pointed to. When you recover that snapshot after a rename, links follow the same note to its new title. If the target is gone and a replacement took the old title, the original reference appears as plain text. Older snapshots without that information resolve by title.

If the text matches but a link has changed, compare its destination before restoring. A target whose title cannot be written unambiguously as a wiki link can be recovered as a manual connection. When recovering an older version of a deleted note, check the warning about the title it had at deletion. Mentions of that title in *other* notes still point to whoever owns the name today.

If you deleted several linked notes, restore them in reverse deletion order. A target must exist for its manual link and explanation to be recovered. Reapply the earlier version after restoring the target if a link was missing.

**Save copy** leaves the original and its cards in place. The new note receives a unique title, the saved contents and any outgoing manual connections to notes still present. It starts unpinned.

If a restored version conflicts with an unfinished edit, look under **New** for the separate draft. Drafts last for the current tab session. A restored quote can still be read after its source book is removed. Recovering the original book or a previous full library requires a backup.

## Retention and privacy

Lumen saves the prior version when you change the title, text, tags, source or connections, including manual links made in Atlas and removed in Notes. Creation, pinning, map movement and automatic link updates after a rename do not create extra versions. A deletion saves the note as it stood when removed.

History stays in this browser and travels with full Lumen backups. Across the library, Lumen keeps up to 50 recent changes, with a 6 MiB budget for the encoded history. The newest change is always kept even if that single version exceeds the budget. Back up regularly to retain older work and protect against loss of browser data.

To permanently remove earlier versions and deleted notes from the local library, choose **All changes → Clear history** and confirm. This clears history for every note, even with a search filter active. Current notes and backups already exported remain intact. Keep exported files private because they can include deleted text.
