import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { seed } from '../../src/seed'
import { downloadBackup } from './download'
import { createNote, expect, test } from './harness'

for (const version of [2, 3, 4, 5, 6]) {
  test(`waits for a held v${version} writer and opens its complete library at the same address`, async ({
    page,
    browserName,
  }) => {
    await checkHeldWriter(page, version, browserName === 'webkit')
  })
}

async function checkHeldWriter(page: Page, version: number, webkit: boolean) {
  const { data, files } = seed()
  for (const board of data.boards) delete board.structure
  data.notes[0].title = 'Existing field notes'
  data.notes[0].tags = ['Reading', 'Behavior', 'READING']
  data.books[0].fraction = 0.35
  data.books[0].bookmarks = [{ page: 1, fraction: 0.7, label: 'Revisit the claim' }]
  data.dailyNew = 9
  data.positions = { 'idea-0': { x: 110, y: 200 } }
  data.flow = { noteId: 'idea-0', started: 1000, step: 1, draft: 'My unfinished answer' }
  if (version >= 4) data.flow.laterQuestion = 'An unfinished question'
  data.cards = Array.from({ length: 129 }, (_, i) => ({
    ...data.cards[i % data.cards.length],
    id: 'earlier-' + i,
    front: 'Question ' + i,
  }))
  files['fig-previous'] = new Blob([new Uint8Array(readFileSync('public/icon-192.png'))], {
    type: 'image/png',
  })
  data.cards[128].figure = {
    id: 'fig-previous',
    width: 192,
    height: 192,
    masks: [{ x: 0.2, y: 0.3, w: 0.4, h: 0.5 }],
  }
  const attachments = await Promise.all(
    Object.entries(files).map(async ([id, file]) => ({
      id,
      type: file.type,
      base64: Buffer.from(await file.arrayBuffer()).toString('base64'),
    })),
  )
  // The old writer deliberately holds its connection until the user closes
  // it. Using a static page keeps the current build out of that tab.
  const old = await page.context().newPage()
  await old.goto('/sun.svg')
  await old.evaluate(
    async ({ data, attachments, webkit, version }) => {
      const stores = ['library', 'books', 'revision', 'working', 'parts']
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('lumen-library', version)
        request.onupgradeneeded = () => {
          for (const store of stores) request.result.createObjectStore(store)
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      // Keep a live reference until the tab is closed.
      Object.assign(window, { historicalWriter: db })
      const tx = db.transaction(stores, 'readwrite')
      tx.objectStore('revision').put(63, 'main')
      for (const key of ['notes', 'cards', 'books', 'boards'] as const) {
        const list = data[key]
        const size = key === 'boards' ? 1 : 128
        for (let i = 0; i < list.length; i += size)
          tx.objectStore('parts').put(list.slice(i, i + size), [key, i])
      }
      for (const key of ['positions', 'flow', 'dailyNew'] as const)
        tx.objectStore('working').put({ [key]: data[key] }, key)
      for (const { id, type, base64 } of attachments) {
        const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0)).buffer
        tx.objectStore('books').put(
          webkit || id === 'fig-previous' ? { bytes, type } : new Blob([bytes], { type }),
          id,
        )
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })
    },
    { data, attachments, webkit, version },
  )

  await page.goto('/#notes/idea-0')
  await expect(page.getByRole('heading', { name: 'Updating your library' })).toBeVisible()
  await old.close()
  await expect(page.getByRole('heading', { name: 'Existing field notes' })).toBeVisible()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const exported = await downloadBackup(page)
  // Topic normalization has been part of opening older libraries since
  // 2.2.1. Compare every other field and all attachments without alteration.
  const expected = structuredClone(data)
  expected.notes[0].tags = ['reading', 'behavior']
  expect(exported.data).toEqual(expected)
  for (const [id, file] of Object.entries(files))
    expect(await exported.files[id].arrayBuffer()).toEqual(await file.arrayBuffer())
  await page.keyboard.press('Escape')
  await createNote(page, 'After the upgrade', 'A new linked idea.')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Restore backup' })).toBeEnabled()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'After the upgrade' })).toBeVisible()
  const olderWriter = await page.evaluate(
    (version) =>
      new Promise<string>((resolve) => {
        const request = indexedDB.open('lumen-library', version)
        request.onsuccess = () => {
          request.result.close()
          resolve('opened')
        }
        request.onerror = () => resolve(request.error!.name)
      }),
    version,
  )
  expect(olderWriter).toBe('VersionError')
}

test('a future writer disconnects the current tab and blocks new opens without resetting data', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Desk' })).toBeVisible()
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('lumen-library', 8)
        request.onupgradeneeded = () =>
          request.result.createObjectStore('future').put('untouched', 'data')
        request.onsuccess = () => {
          request.result.close()
          resolve()
        }
        request.onerror = () => reject(request.error)
      }),
  )
  const warning = page.getByRole('alert')
  await expect(warning).toContainText('This tab lost its library connection.')
  await expect(warning.getByRole('button', { name: 'Backup' })).toBeVisible()
  await expect(warning.getByRole('button', { name: 'Retry' })).toHaveCount(0)
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Your library uses a newer Lumen version' }),
  ).toBeVisible()
  await expect(page.getByText(/Keep your browser’s site data/)).toBeVisible()
  const preserved = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('lumen-library')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const read = db.transaction('future').objectStore('future').get('data')
          read.onerror = () => reject(read.error)
          read.onsuccess = () => resolve([db.version, read.result])
          db.close()
        }
      }),
  )
  expect(preserved).toEqual([8, 'untouched'])
})
