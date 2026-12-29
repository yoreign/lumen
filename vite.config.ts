import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

function offlineAssets(): Plugin {
  return {
    name: 'lumen-offline',
    apply: 'build',
    enforce: 'post',
    writeBundle(output) {
      const root = output.dir!
      const paths = readdirSync(root, { recursive: true, withFileTypes: true })
        .filter((file) => file.isFile())
        .map((file) => join(file.parentPath, file.name).slice(root.length).replaceAll('\\', '/'))
        .filter((path) => path !== '/sw.js' && !path.endsWith('.map'))
        .sort()
      const template = readFileSync('scripts/offline-worker.js', 'utf8')
      const version = createHash('sha256').update(template)
      for (const path of paths) version.update(path).update(readFileSync(join(root, path)))
      writeFileSync(
        join(root, 'sw.js'),
        template
          .replace('__STATIC_PATHS__', JSON.stringify(paths))
          .replace('__VERSION__', JSON.stringify(version.digest('hex').slice(0, 18))),
      )
    },
  }
}
export default defineConfig({ plugins: [react(), offlineAssets()] })
