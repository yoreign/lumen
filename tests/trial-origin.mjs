import { pathToFileURL } from 'node:url'

// Default to the actual file protocol. A managed Chromium can explicitly
// test the same bytes on a synthetic origin without a server or external
// requests. This checks storage isolation but cannot exercise file: quirks.
export async function trialOrigin(context, file) {
  if (process.env.LUMEN_TRIAL_ORIGIN !== 'mock') return pathToFileURL(file).href
  const url = 'http://127.0.0.1:4179/trial.html'
  console.log('Testing trial on an isolated, offline HTTP origin')
  await context.route(url, (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({
          path: file,
          contentType: 'text/html; charset=utf-8',
          headers: { 'Cache-Control': 'no-store' },
        })
      : route.abort(),
  )
  return url
}
