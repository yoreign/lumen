# Study tools and optional models

Choose **Settings → General → AI assistance → AI connector**. Lumen detects a local Codex server or a supported browser model. Choose **Keep this choice** to keep the detected connector. A manual choice persists across tabs and restarts in this browser. Choose **Off** to hide AI actions. Flashcard **Quick templates** always work offline.

## Codex with ChatGPT

Run `codex login status` on this computer. If needed, run `codex login` and choose ChatGPT. Start one server in the Lumen folder with `node serve.mjs --codex`. Open [Lumen](http://127.0.0.1:4173/) and select **Codex (ChatGPT)** in **Settings → General → AI assistance**. **Check connection** checks the local sign-in without sending study material or starting a model request.

Each action starts a separate task in Lumen. Check the preview before submitting. **Generate draft** for a flashcard or **Send to AI** for other tasks sends the material to OpenAI through the local Codex CLI. **Generate again** repeats the same request. Requests use your ChatGPT account and are subject to your plan’s usage limits and credit settings. Lumen rejects API-key sign-ins and never switches a local request to Codex automatically.

The flashcard panel shows the source and extra instructions directly. Other text tasks offer **Adjust**. Leave **Optional instruction** blank to use its defaults or add a focus such as “Test why this happens.” The instruction is limited to 240 characters. It appears in the preview and stays with this request. Switching tasks starts fresh. For PDF transcription, crop the image to choose what to share.

### Choose the action where you work

| Where                                           | Action                                               | What happens                                                                                                                                                                                                                                                                        |
| ----------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reader, beside a passage comment                | **Explain this passage**                             | Ask for a short explanation. After writing a comment, **Check against passage** asks a question about your interpretation.                                                                                                                                                          |
| Fleeting note or reference entry editor         | **Review fleeting note** or **Review comment**       | Start with a question about your writing. Ask for a small edit or an example to test your idea.                                                                                                                                                                                     |
| Main note editor                                | **Review main note**                                 | Check for one clear idea, reasoning, title, placement or support from a chosen citation. Start with a guiding question. Request edits, a title, a split, possible links or a thought experiment separately. **Compare placements** can help a new note follow an earlier main note. |
| Flashcard editor                                | **Draft with AI** or **Improve with AI**             | Choose the front, back or both sides and a recall goal. A saved flashcard keeps its schedule when edited.                                                                                                                                                                           |
| After revealing a flashcard                     | **Check recall with AI** or **Check this flashcard** | Compare a typed attempt with the revealed answer, or check whether the question is ambiguous. Choose your own grade.                                                                                                                                                                |
| Connections or Maps                             | **Suggest a link with AI**                           | Review a proposed connection and reason from up to six candidates. **Review link** opens the relationship editor.                                                                                                                                                                   |
| Connections                                     | **Explain this train**                               | Read an explanation of a path Lumen verified against saved links. A proposed connection is separate until you save it.                                                                                                                                                              |
| Maps                                            | **Review outline** or **Review Topic hub**           | Look for a missing step in an ordered argument or a missing perspective in an unordered group. Select up to eight main notes to review at once.                                                                                                                                     |
| Connections, Maps or Flow, under **By meaning** | **Rank with AI**                                     | Compare up to 12 local matches. **Use this ranking** rearranges this view. **Restore local results** undoes it.                                                                                                                                                                     |
| PDF → Read text                                 | **Transcribe with AI**                               | Check the preview of a cropped scan or whole page, then compare the transcription with the original before choosing **Use transcription**.                                                                                                                                          |

### Review the result

**Try a flashcard from a main note.** Choose **Use for this flashcard** and select the whole note, a selection or a particular citation. Open **Draft with AI**. To get an answer for a question you wrote, choose to draft the back, include your front and check the preview. Choose **Generate draft**. Review the answer and choose **Apply to back** to edit it. **Undo changes** recovers the previous text. Finish with **Save flashcard**. [See the full workflow](cards.md#get-help-with-wording).

**Try a split.** In **Review main note**, ask about one clear idea. With a short draft containing separate sentences, choose **Preview split**. Codex can propose a boundary and two titles. Lumen takes both bodies from your existing text. Choose **Review both main notes** to see how the parts fit before accepting anything. A title or wording change can be reverted with **Undo suggestion** in the editor.

**Try a connection.** Start with **Review main note** and read the guiding question. Choose **Suggest links**. To remember what prompted a new note, try **Compare placements** instead. Search across topics or narrow to one curated Topic hub. The filter stays local. Use **Adjust** to remove candidates before sending. **Add link to draft** adds a proposed link to the editor. **Undo suggestion** reverses it. In Connections, choose **Find connections** and then **Suggest a link with AI** to review and name a relationship between saved main notes.

**Stop request** cancels a pending suggestion. Editing the input, changing tasks or closing the panel discards pending results. Cancellation cannot recall material already sent. Suggestions cannot save notes or flashcards, add links, assign addresses, change outlines or grade reviews on their own.

### What gets shared

- A flashcard draft uses up to 1,500 source characters and can include the side you keep, up to 240 characters on the front or 480 on the back. **Improve with AI** uses the current flashcard itself.
- A writing review uses up to 3,000 characters, with a title when relevant. A source check adds a single passage of up to 1,500 characters. A recall check can include up to 2,000 characters of revealed reference text.
- For links and placement, the starting excerpt uses up to 500 characters, each candidate up to 200 and each title up to 96. Trains and outlines use up to 400 characters per step plus titles. Lumen maps temporary labels back to your notes locally.
- Each request has its own instructions and reply format. Lumen leaves out internal library IDs, tags, review logs and past requests. Check the excerpts themselves for sensitive information before sending. A model can make mistakes or miss context outside the chosen text.

The connector uses a recent [Codex CLI](https://developers.openai.com/codex/noninteractive/) with structured, ephemeral, read-only requests. Only one request runs at a time. The Node server uses a private temporary folder for the reply schema and any scan image, then removes it when the request finishes. Set `LUMEN_CODEX_BIN` to the absolute CLI path if needed. Use the connector on a trusted personal computer and keep it on loopback. To disable it, restart with `node serve.mjs`. The Python server and single-file trial run without the connector.

## Finding notes with different vocabulary

Select a note in a map and press **U**, then **By meaning**. You can also choose **By meaning** in [Connections](discovery.md) or in the related-notes panel in Flow. Try “Solar energy” and “Photovoltaic cells” in separate notes. Compare both excerpts and ask what one idea actually explains about the other.

A small English text model runs on this device. It ranks similar wording, including cases where two notes use different words. It can miss relationships and put opposites together. The closest result can still be unrelated. Nothing gets linked, rewritten, scheduled or graded by the search. Choose a direction and save the relationship yourself.

- The model uses up to 240 characters of title and the first 1,600 characters of a note. A source quotation can supply missing text. The individual Flow exercise starts with the opening of your reflection and its reading context.
- The scanner keeps up to 12 results above a minimum cosine similarity of 0.22. This is a list-size and noise control. It has no interpretation as a percentage of confidence.
- Existing direct links in either direction stay out of the two note-discovery views. Connections and structure notes use main notes as suggestions.
- The bundled table is about 4.1 MB. The scanner uses temporary memory and runs locally. The app stores no separate library of vectors. When a browser blocks workers, the same calculation runs in short batches on the page. If the model itself cannot load, choose the regular word or topic filters.
- For equations, non-English text, names and exact quotations, start with literal search, unlinked mentions or shared terms. English associations can be particularly misleading for symbols and technical shorthand.

## Optional browser language model

In browsers that expose the [Prompt API](https://developer.chrome.com/docs/ai/prompt-api), select **On-device browser model** in Settings to draft or improve flashcards and suggest links. The browser decides whether its English text model is available. Many browsers and devices lack support. If the browser needs to download a model, Lumen asks first. The download can be several GB, and the browser may continue it after cancellation.

Check the source in a flashcard or open **Review input excerpts** for a link. A flashcard uses up to 1,500 characters of source text and optional excerpts of the current question and answer. Link review uses a starting note and up to six candidates from the current list. The browser receives bounded titles and passages with temporary candidate labels. It does not need library IDs. This option always runs locally.

A generated flashcard or explanation can be inaccurate even when it reads well. Read both notes, check the source and edit the wording. Applying a draft puts it in the flashcard editor. **Review link** opens a proposal and leaves the relationship for you to name. Neither action saves without another decision. Changing a draft cancels work on the previous version.

## Verification and limits

The [English fixture](../tests/meaning-pairs.ts) contains 32 pairs of short notes and six distractors without designated partners. Each pair represents one useful association. Other answers may also be worthwhile. The examples were written independently of the model scores, with different vocabulary and some deliberately similar distractors. This small engineering check measures retrieval on these examples only.

The shipped 128-dimensional table retrieved the designated partner first in 7 of 64 directions, in the first six in 31, and in the first twelve in 40. All six distractors returned candidates. The regular suggestions did not retrieve the designated partners in their first six on this deliberately low-overlap set without tags or graph links. In a real notebook, tags, explicit links and shared words often provide better clues. These results informed the model choice, which limits their value as a prediction of future performance.

Run `npx vitest run --dir tests tests/meaning.test.ts --reporter=verbose` from an installed source checkout. The tests use the actual bundled weights. Browser language model tests use a simulated Prompt API to exercise permissions, cancellation, validation and editing. They do not establish generation quality on a particular device.

Run `node --test tests/codex.mjs` to check the connector with a temporary stand-in CLI. The browser tests in `tests/integration/codex.pw.ts` and `tests/integration/study-coach.pw.ts` intercept the connector with synthetic replies. They check what is sent, how requests are canceled and when proposed changes take effect without using a ChatGPT account.

## Rebuilding the packaged table

Lumen includes a quantized copy of [MinishLab Potion-base-4M](https://huggingface.co/minishlab/potion-base-4M/tree/9b3cff412d30be9ae8603fe10224c224f3401869) under the MIT license. See [third-party notices](../THIRD-PARTY.txt). From that revision, place `model.safetensors` and `tokenizer.json` together in a local directory. Only developers reproducing the conversion need those files.

Run `node scripts/pack-vectors.mjs /path/to/files` from the source root. The [packer](../scripts/pack-vectors.mjs) verifies the two source digests, converts each row of 128 floats to signed eight-bit values with one floating-point scale per row, and writes the 29,528 vocabulary entries in token ID order. The encoded file is 4,117,402 bytes. The relative root mean square error in the weights is about 0.73%.

The [local encoder](../src/assistant/vectors.ts) lowercases, separates punctuation, removes combining accents, finds WordPiece tokens, and normalizes the sum of their vectors. It stops at 512 pieces and ignores unknown words. Vectors are compared by dot product. This is a compact similarity implementation optimized for English excerpts. The app uses the converted table directly at runtime.
