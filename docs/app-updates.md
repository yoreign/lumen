# Update Lumen in place

[Upgrading from 2.3.0? Follow the 2.4.0 walkthrough.](upgrade-2.4.md)

Use **Settings → Updates** or press **Ctrl+K** or **⌘K**, search for **App updates** and press **Enter**. This works in the built local edition on `http://127.0.0.1:4173/` with the Node or Python launcher from 2.3.0 or later.

1. Finish editing, including drafts under **New**. Finish or leave any active review. Close other Lumen windows after saving their work.
2. Choose **Check for updates**. If a newer compatible release is available, Lumen shows its version and download size. **Back up first** exports an unencrypted copy of the saved library. Keep it private and [verify the download](backup.md).
3. Choose **Install update**. Leave the launcher running while the app downloads and verifies the files. Your current page stays open. You can return to **Settings → Updates** later.
4. You can still choose **Back up first** after installation. Choose **Reload Lumen** when ready. Keep Settings open through the checks. Closing it cancels the pending reload. If offline access is enabled, Lumen refreshes and checks the offline files before reloading. If another window is using that copy, close it and try again. Check the new version in Settings and open a familiar note or book.

The update stays with this Lumen folder. Continue using the same browser profile, hostname and port. Your library lives in that browser, separately from the app files. An update never asks you to upload your library, install packages or rebuild the app.

## What if the update cannot finish?

- **No stable release yet** means GitHub has no published stable release for this project. New commits on the main branch do not trigger an update.
- **Launcher unavailable** means you may be running offline. Start the original launcher from the same folder. A hosted preview, development server, custom static folder or temporary trial cannot install a local app update.
- **Couldn’t reach GitHub** means a network, proxy or certificate check failed. Check the connection and try again later. GitHub may also temporarily limit anonymous requests. Keep TLS verification enabled.
- **Couldn’t verify or save the release** means Lumen kept its running files. Check that the folder is writable and has free space, then check again. Lumen rejects incomplete downloads and unexpected releases. A later release may need a new launcher.
- **Backup failed** when you chose **Back up first**? If an attachment is missing, choose **Download recovery copy** beside the warning. It saves your notes and readable files. Keep any earlier complete backup to recover missing books and diagrams. [Check the copy](backup.md) before proceeding.
- **The launcher skipped an incomplete update** means it found a damaged copy on disk. If your tab is newer, keep it open. Choose **Check for updates**. If GitHub still offers your version, use **Back up first** and then **Repair local files**. This restores the verified app files without reloading your tab. If a newer version is available, you can install it normally. Lumen will never offer a downgrade.
- **Offline copy didn’t refresh** means the new build may already be on disk. Keep the launcher running. Use **Settings → Offline** to check or repair files, then retry **Reload Lumen**. If necessary, [refresh an older copy](portable.md#refresh-an-older-copy). **Do not clear browser site data.**
- **Older installations** need a launcher with the update feature once. Follow [the library upgrade guide](database-upgrade.md) and keep your original browser profile and address.

## How verification works

Opening Settings reads the local launcher's version. Only a check or installation contacts GitHub. Requests use the public latest stable release for [yoreign/lumen](https://github.com/yoreign/lumen). GitHub and its download host receive normal connection details such as your IP address. Lumen sends no account token, library data, file paths, or study history.

The launcher accepts a numeric stable version newer than the running app. When you choose Install, it checks the selected version and SHA-256 digest against the latest release again. It requires the expected asset name, HTTPS address, byte length and GitHub-provided digest. This trusts the repository's publishers and GitHub over TLS. The digest detects changed or damaged files. It is not an independent author signature.

The download is a bounded set of static browser assets. The launcher verifies the app version, offline manifest, individual file hashes and required reader and OCR assets before switching. It writes one temporary file beside the app, verifies it on disk, then atomically replaces the inactive copy. Nothing is extracted to arbitrary paths. The two managed files are `.lumen-update-v1-a` and `.lumen-update-v1-b`. At startup the launcher uses the newest valid version among these files and the original build. A damaged update is skipped. Keep the installation folder private and writable only by trusted users.

Updates can change the browser app, including the code that handles your library. They leave the launcher, optional Codex connector, source tree and original `dist` files alone. Database migrations apply when you open a newer app. Returning to older app files cannot reverse a database migration. Keep a verified backup.

## Preparing a compatible build

Use a clean checkout and the [source build instructions](portable.md#for-developers). Set a new numeric version in `package.json` and its lockfile. Run `npm run release` to produce the three local archives and `release/Lumen-update-v1.gz`. This command only creates files locally.

Run `node --test tests/update-bundle.mjs tests/updates.mjs tests/update-journey.mjs` with Node 24, Python 3 and Chromium available. The rehearsal builds a second version in a temporary directory. It checks both launchers, with offline access enabled on both and a separate online-only run on Node. It exports backups before installation, after reopening Settings and after reloading the page. It compares the saved library and attachment bytes, then restarts the server. The offline runs also damage a disposable update and verify that an in-app repair restores the exact original bytes. The tests never use an existing browser profile or a real release.

To test the exact upgrade from the previous release, also run `LUMEN_PREVIOUS_DIR=/path/to/previous-checkout node --test tests/update-journey.mjs` after `npm run release`. Use a trusted previous source checkout with a built `dist` folder. The rehearsal uses its app and both launchers with the current `release/Lumen-update-v1.gz` and a local test feed. It restyles a saved mark in the margin, checks that the original comment and identifiers survive, then creates and exports a joined underline after upgrading.

For a compatible stable GitHub release, attach that exact gzip file under its original name to the matching tag, such as `v2.4.0` for version `2.4.0`. Check that the release asset's SHA-256 digest matches the packaging output. Only offer this format for app builds compatible with the existing launchers. A release requiring launcher changes should omit this asset and explain the migration in its release notes.

### Stage the five downloads on GitHub

Maintainers can run **Stage a Lumen release** by hand from the Actions tab. It accepts an empty, stable draft with a `v` tag targeting the exact current commit on `main`. It never publishes the release or overwrites an asset.

First, build and test the downloads in a clean checkout with Node 24.22.3. Use the commit timestamp to make the ZIP files reproducible.

```sh
npm ci
SOURCE_DATE_EPOCH=$(git log -1 --format=%ct) npm run release
npm run trial
(cd release && sha256sum Lumen-Codex.zip Lumen-local.zip Lumen-source.zip Lumen-trial.html Lumen-update-v1.gz | sha256sum)
gh api repos/yoreign/lumen/releases --jq '.[] | select(.draft) | [.id, .tag_name, .target_commitish]'
```

Enter the numeric draft ID and the 64-character checksum from the command above. GitHub rebuilds from source with read access. A separate job verifies all five files against that checksum and attaches them to the draft. Check the filenames, release notes and GitHub digests before publishing. An unpublished draft stays invisible to the in-app updater.
