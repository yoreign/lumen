# What the local models do

**Start with the source.** In the new card editor, try **Next idea** or **Ctrl/⌘ + .** for another question format. Apply the suggestion with **Ctrl/⌘ + Shift + .**, then check the answer against the passage. **Undo idea** recovers the draft you had before applying a suggestion. This works without a language model.

## Finding notes with different vocabulary

Select a note in a map and press **U**, then **By meaning**. You can also choose **By meaning** in [Discover](discovery.md) or in the related-notes panel in Flow. Try “Solar energy” and “Photovoltaic cells” in separate notes. Compare both excerpts and ask what one idea actually explains about the other.

A small English text model runs on this device. It ranks similar wording, including cases where two notes use different words. It can miss relationships and put opposites together. The closest result can still be unrelated. Nothing gets linked, rewritten, scheduled or graded by the search. Choose a direction and save the relationship yourself.

- The model uses up to 240 characters of title and the first 1,600 characters of a note. A source quotation can supply missing text. The individual Flow exercise starts with the opening of your reflection and its reading context.
- The scanner keeps up to 12 results above a minimum cosine similarity of 0.22. This is a list-size and noise control. It has no interpretation as a percentage of confidence.
- Existing direct links in either direction stay out of the two note-discovery views. Maps normally suggest main notes, and include captures you deliberately placed on that map.
- The bundled table is about 4.1 MB. The scanner uses temporary memory. No remote service receives your study text, and the app stores no separate library of vectors. When a browser blocks workers, the same calculation runs in short batches on the page. If the model itself cannot load, choose the regular word or topic filters.
- For equations, non-English text, names and exact quotations, start with literal search, unlinked mentions or shared terms. English associations can be particularly misleading for symbols and technical shorthand.

## Optional browser language model

In browsers that expose the [Prompt API](https://developer.chrome.com/docs/ai/prompt-api), **On-device AI** offers an additional option. The browser decides whether its English text model is available. Many browsers and devices lack support. If the browser needs to download a model, Lumen asks first. The download can be several GB, and the browser may continue it after cancellation.

Open **Review input excerpts** before generating. A card uses up to 1,500 characters of source text and optional excerpts of the current question and answer. Link review uses a starting note and up to six candidates from the current list. The browser receives bounded titles and passages with temporary candidate labels. It does not need library IDs. Lumen provides no remote fallback.

A generated card or explanation can be inaccurate even when it reads well. Read both notes, check the source and edit the wording. **Use in editor** applies an editable card draft. **Review link** opens a proposal and leaves the relationship for you to name. Neither action saves without another decision. Changing a draft cancels work on the previous version.

## Verification and limits

The [English fixture](../tests/meaning-pairs.ts) contains 32 pairs of short notes and six distractors without designated partners. Each pair represents one useful association. Other answers may also be worthwhile. The examples were written independently of the model scores, with different vocabulary and some deliberately similar distractors. This small engineering check measures retrieval on these examples only.

The shipped 128-dimensional table retrieved the designated partner first in 7 of 64 directions, in the first six in 31, and in the first twelve in 40. All six distractors returned candidates. The regular suggestions did not retrieve the designated partners in their first six on this deliberately low-overlap set without tags or graph links. In a real notebook, tags, explicit links and shared words often provide better clues. These results informed the model choice, which limits their value as a prediction of future performance.

Run `npx vitest run --dir tests tests/meaning.test.ts --reporter=verbose` from an installed source checkout. The tests use the actual bundled weights. Browser language model tests use a simulated Prompt API to exercise permissions, cancellation, validation and editing. They do not establish generation quality on a particular device.

## Rebuilding the packaged table

Lumen includes a quantized copy of [MinishLab Potion-base-4M](https://huggingface.co/minishlab/potion-base-4M/tree/9b3cff412d30be9ae8603fe10224c224f3401869) under the MIT license. See [third-party notices](../THIRD-PARTY.txt). From that revision, place `model.safetensors` and `tokenizer.json` together in a local directory. Only developers reproducing the conversion need those files.

Run `node scripts/pack-vectors.mjs /path/to/files` from the source root. The [packer](../scripts/pack-vectors.mjs) verifies the two source digests, converts each row of 128 floats to signed eight-bit values with one floating-point scale per row, and writes the 29,528 vocabulary entries in token ID order. The encoded file is 4,117,402 bytes. The relative root mean square error in the weights is about 0.73%.

The [local encoder](../src/assistant/vectors.ts) lowercases, separates punctuation, removes combining accents, finds WordPiece tokens, and normalizes the sum of their vectors. It stops at 512 pieces and ignores unknown words. Vectors are compared by dot product. This is a compact similarity implementation optimized for English excerpts. The app uses the converted table directly at runtime.
