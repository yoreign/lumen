import type { Page } from '@playwright/test'

// Hold the revision store in an earlier read transaction. The write cannot
// commit until we release the reader, regardless of machine or disk speed.
export async function withBlockedWrite(page: Page, check: () => Promise<void>) {
  const reader = await page.evaluateHandle(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('lumen-library')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const revision = db.transaction('revision').objectStore('revision')
    let reading = true
    function next() {
      if (reading) revision.get('main').onsuccess = next
    }
    next()
    return () => {
      reading = false
      db.close()
    }
  })
  try {
    await check()
  } finally {
    await reader.evaluate((release) => release())
    await reader.dispose()
  }
}
