import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { parseBackup } from '../../src/backup'

/** Read the download in the host process to verify the exported bytes, with no fixtures in app storage. */
export async function downloadBackup(page: Page, button = 'Export backup') {
  const pending = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: button }).click()
  const backup = await pending
  const buffer = await readFile(await backup.path())
  const file = { name: backup.suggestedFilename(), mimeType: 'application/octet-stream', buffer }
  const { data, files } = await parseBackup(new Blob([new Uint8Array(buffer)]))
  return { data, files, file }
}
