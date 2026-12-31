import { trial } from '../edition'
import type { Store } from '../store'
import type { Library } from '../types'
import { download } from '../utils'

// A view or dialog may fail before Settings can mount. Recovery and Settings
// share the same snapshot checks, export format and partial-copy warnings.
export async function downloadLibrary(
  store: Store,
  data: Library,
  setStatus: (message: string) => void,
  recovery = false,
  beforeRestore = false,
) {
  try {
    const { exportBackup, recoveryBackup } = await import('../backup')
    let memoryOnly = false
    const file = await store.prepareBackup(
      data,
      () => {
        if (recovery) return recoveryBackup(data, store.getBlob)
        return exportBackup(data, store.getBlob, (fraction) =>
          setStatus('Preparing backup · ' + Math.floor(100 * fraction) + '%'),
        )
      },
      recovery
        ? (read) => {
            memoryOnly = true
            return recoveryBackup(data, read)
          }
        : undefined,
    )
    if (!file) {
      setStatus(
        !trial && store.snapshot().status === 'saved'
          ? 'The library changed. Reload this tab, then export again.'
          : 'The library changed. Keep this tab open and try exporting again.',
      )
      return
    }
    if (memoryOnly) {
      download(file, 'Lumen-tab-recovery.lumen')
      setStatus('Recovery copy prepared. Books and diagrams stored only on disk were left out.')
      return
    }
    const name = recovery ? 'recovery' : new Date().toISOString().slice(0, 10)
    download(file, 'Lumen-' + name + (beforeRestore && !recovery ? '-before-restore' : '') + '.lumen')
    setStatus(
      recovery
        ? 'Recovery copy prepared. Unavailable files were left out.'
        : 'Backup prepared. Check that the file finished downloading and keep it somewhere safe.',
    )
  } catch (e) {
    if (recovery) {
      download(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'Lumen-raw-data.json')
      setStatus('Raw JSON prepared for manual recovery. Only .lumen files can be restored here.')
      return
    }
    setStatus(e instanceof Error ? e.message : 'Backup failed.')
    return 'retry' as const
  }
}
