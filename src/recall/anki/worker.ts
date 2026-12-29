import init from '@sqlite.org/sqlite-wasm'
import wasmFile from '@sqlite.org/sqlite-wasm/sqlite3.wasm?url'
import { PackageError, type ImportResult } from './common'
import { extractDatabase } from './archive'
import { readDatabase } from './database'

// Explicit local URL also works when a dev server prebundles dependencies.
const initialize: (options: { locateFile: (name: string) => string }) => ReturnType<typeof init> = init

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  let result: ImportResult
  try {
    const collection = extractDatabase(new Uint8Array(await file.arrayBuffer()))
    const sqlite = await initialize({ locateFile: () => wasmFile })
    result = { deck: readDatabase(sqlite, collection) }
  } catch (error) {
    result = {
      error:
        error instanceof PackageError
          ? error.message
          : 'Could not read this Anki deck. Try a fresh .apkg export or a plain-text file.',
    }
  }
  self.postMessage(result)
}
