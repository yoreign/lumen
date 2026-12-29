export function uid() {
  return (
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(
      '',
    )
  )
}
export const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement && !!target.closest('input,select,textarea,[contenteditable="true"]')
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name.replace(/[\\/:*?"<>|]/g, '_')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

export const modifierKey = /Mac|iPhone|iPad|iPod/.test(globalThis.navigator?.platform ?? '')
  ? '⌘'
  : 'Ctrl'
