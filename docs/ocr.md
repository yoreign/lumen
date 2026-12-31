# How text recognition works

Lumen can read a page or crop of printed English in a PDF. See [Cite text from a scanned PDF](reading.md#cite-text-from-a-scanned-pdf) for the controls. Select an area, then start recognition explicitly. Opening a book, searching, selecting a passage or adjusting a crop never starts recognition.

## What stays on this device

- PDF.js draws the selected area again from the PDF. This keeps page tints, highlights and controls out of the image. The image beside the editor is the input to recognition.
- A dedicated browser worker reads the image locally with Tesseract. It loads three static assets from the same origin as Lumen. If this fails, you can type the text manually.
- The worker ends on completion, cancellation, failure or a two-minute timeout. Leaving the editor releases the temporary image and transcription. Closing or reloading the tab before transferring your work loses edits.
- Choose **New reference entry** (**Ctrl/⌘+Enter**) to quote the checked text in the [book’s reference note](book-notebook.md). Your own comment goes below the quotation. Choose **Create flashcard** (**Ctrl/⌘+Shift+Enter**) to use the checked text as the answer. Review the wording and save in the editor.
- The citation returns to the current position for a full page or near the vertical midpoint of a crop. It has no character offsets. To attach the image itself, use [Capture diagram](reading.md#study-a-diagram).

## Optional Codex transcription

When [Codex is enabled](models.md#codex-with-chatgpt), choose **Transcribe with AI** after the local attempt. **Send to AI** shares the preview image with OpenAI, including the entire page if you selected it. Crop first to limit what you share. The PDF file and your typed corrections stay in the browser. **Use transcription** replaces the editor text with the proposed wording. Check it before saving a reference entry or flashcard.

## Reading quality

The engine analyzes a full page for text blocks. A smaller crop is treated as one continuous block, so select one column at a time. It can miss text, swap similar characters or change the order of lines. Check especially units, minus signs, decimal points and names. Use the image itself when the layout carries meaning.

Rendering aims for 240 dots per inch, capped at 4.2 million pixels and 3,000 pixels per side. A smaller crop can preserve more detail on a large sheet. Magnifying the preview only helps you inspect it. Low-resolution originals still have limited detail.

## Installing and troubleshooting

The portable edition already includes the engine and model. For an installed browser copy, use **Settings → Offline → Enable offline access** before disconnecting. If files are missing, reconnect to the same Lumen installation and use **Check offline files** and **Repair offline files** in Settings. You can still type the passage yourself in the transcription editor.

The source build uses `npm ci` to install pinned `tesseract.js-core` 6.1.2 and `@tesseract.js-data/eng` 1.0.0. The postinstall script copies the LSTM WebAssembly engine, its JavaScript bindings and the compressed integer English model to `public/ocr/`. Together these files occupy about 5.7 MiB. They are included in the production offline cache with the rest of the application. Only a recognition command starts the engine. See [third-party notices](../THIRD-PARTY.txt) for terms.

Run `npx vitest run tests/ocr.test.ts` for rendering limits and `npx playwright test ocr.pw.ts capture.pw.ts` for end-to-end coverage with locally generated PDF fixtures.
