export interface DocumentInfo {
  title: string
  author: string
  pages: number
  thumbnail: () => Promise<string | undefined>
}

export interface Section {
  page: number
  title: string
}

export interface ReadingDocument extends DocumentInfo {
  outline: () => Promise<Section[]>
  /** Returns the subtree of selectable text. The host is owned by one render. */
  render: (host: HTMLElement, page: number, width: number, signal: AbortSignal) => Promise<HTMLElement>
  text: (page: number) => Promise<string>
  destroy: () => void
}

export async function loadDocument(blob: Blob, format: 'pdf' | 'epub'): Promise<ReadingDocument> {
  const bytes = await blob.arrayBuffer()
  if (format === 'pdf') return (await import('./pdf')).openPdf(bytes)
  return (await import('./epub')).openEpub(bytes)
}

export function thumbnailOf(image: ImageBitmap) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(240 / image.width, 360 / image.height, 1)
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const context = canvas.getContext('2d')
  if (!context || !canvas.width || !canvas.height) return
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.82)
}
