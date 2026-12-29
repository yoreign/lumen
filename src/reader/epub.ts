import { unzip, type Unzipped } from 'fflate'
import { staticFigure } from './figures'
import { imageBlob, raster, sectionImages } from './raster'
import { thumbnailOf, type ReadingDocument, type Section } from './document'
import { appendBlockBreak } from './text'

const MiB = 1024 * 1024

function unpack(bytes: ArrayBuffer) {
  let total = 0
  let count = 0
  return new Promise<Unzipped>((resolve, reject) => {
    unzip(
      new Uint8Array(bytes),
      {
        filter(file) {
          // Ignore fonts, video and scripts. Archive paths never touch the filesystem.
          if (!/\.(?:html?|xhtml?|xml|ncx|opf|jpe?g|png|webp|gif|avif|svg)$/i.test(file.name))
            return false
          total += Math.max(file.size, file.originalSize)
          if (++count > 10_000 || total > 192 * MiB || file.originalSize > 32 * MiB) {
            throw new Error('This EPUB is too large to unpack safely.')
          }
          return !file.name.split('/').some((segment) => segment === '..' || segment === '__proto__')
        },
      },
      (error, entries) => {
        if (error) reject(new Error('Could not open this EPUB. Try an unencrypted copy.'))
        else resolve(entries)
      },
    )
  })
}

const decode = (encoded: string) => {
  try {
    return decodeURIComponent(encoded)
  } catch {
    return encoded
  }
}

/** Resolve an EPUB-relative reference without ever requesting its URL. */
export function localFile(from: string, href: string) {
  if (!href || /^[a-z][\w+.-]*:|^\/\//i.test(href.trim())) return ''
  const segments = href.startsWith('/') ? [] : from.split('/').slice(0, -1)
  const part = decode(href.split(/[?#]/)[0])
  if (!part) return from
  for (const name of part.split('/')) {
    if (!name || name === '.') continue
    if (name === '..') {
      if (!segments.pop()) return ''
    } else segments.push(name)
  }
  return segments.join('/')
}

function xml(text: string) {
  if (text.length > 8 * MiB || /<!ENTITY/i.test(text)) throw new Error('Unsupported EPUB metadata.')
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error('This EPUB has invalid metadata.')
  return doc
}

function markup(text: string) {
  // The content of a <template> is inert. We never insert the template or its
  // nodes. Rebuild only the small vocabulary of safe elements below.
  const template = document.createElement('template')
  template.innerHTML = text
  return template.content
}

const blocks = new Set(
  (
    'p div section article header footer aside nav h1 h2 h3 h4 h5 h6 ' +
    'blockquote pre ul ol li dl dt dd table thead tbody tfoot caption tr th td hr br figure figcaption'
  ).split(' '),
)
const tags = new Set([
  ...blocks,
  ...'strong em b i small cite q code kbd sup sub s span ruby rt rp abbr dfn'.split(' '),
])
const drop = new Set(
  'script style iframe frame object embed audio video canvas template head title link meta noscript'.split(
    ' ',
  ),
)
const clean = (text?: string | null) => text?.replace(/\s+/g, ' ').trim() || ''
const elements = (root: Document | Element, name: string) =>
  Array.from(root.getElementsByTagNameNS('*', name))

function unavailable(reason: string, alt: string, id: string | null) {
  // Keep the explanation visible and accessible without adding characters
  // to the text stream used for search, quotations and saved offsets.
  const fallback = document.createElement('span')
  fallback.className = 'reader-missing-image'
  fallback.setAttribute('role', 'img')
  fallback.setAttribute('aria-label', reason + (alt ? '. ' + alt : ''))
  if (id) fallback.dataset.anchorId = id
  return fallback
}

function appendFigure(parent: Node, figure: Element | undefined, id: string | null) {
  if (!figure) return
  if (id) figure.setAttribute('data-anchor-id', id)
  parent.appendChild(figure)
}

export async function openEpub(bytes: ArrayBuffer): Promise<ReadingDocument> {
  const files = await unpack(bytes)
  const decoder = new TextDecoder()
  const read = (ref: string) => {
    const entry = files[ref]
    if (entry?.[0] === 0xff && entry[1] === 0xfe) return new TextDecoder('utf-16le').decode(entry)
    if (entry?.[0] === 0xfe && entry[1] === 0xff) return new TextDecoder('utf-16be').decode(entry)
    return decoder.decode(entry)
  }
  if (!files['META-INF/container.xml']) throw new Error('This file is not a valid EPUB.')
  const container = xml(read('META-INF/container.xml'))
  const opf = decode(elements(container, 'rootfile')[0]?.getAttribute('full-path') || '')
  if (!files[opf]) throw new Error('This EPUB is missing its contents list.')
  const pkg = xml(read(opf))
  const manifest = new Map<string, string>()
  let nav = ''
  let ncx = ''
  let cover = ''
  for (const item of elements(pkg, 'item')) {
    const path = localFile(opf, item.getAttribute('href') || '')
    const id = item.getAttribute('id')
    if (!files[path] || !id) continue
    manifest.set(id, path)
    const properties = item.getAttribute('properties')?.split(/\s+/)
    if (properties?.includes('nav')) nav = path
    if (properties?.includes('cover-image')) cover = path
    if (item.getAttribute('media-type') === 'application/x-dtbncx+xml') ncx = path
  }
  const coverId = elements(pkg, 'meta')
    .find((el) => el.getAttribute('name') === 'cover')
    ?.getAttribute('content')
  cover ||= manifest.get(coverId || 'cover') || ''
  const spine = elements(pkg, 'itemref')
    .map((item) => manifest.get(item.getAttribute('idref') || ''))
    .filter((item): item is string => !!item)
  if (!spine.length) throw new Error('No readable chapters were found in this EPUB.')
  if (spine.length > 10_000) throw new Error('This EPUB has too many chapters.')
  // Font obfuscation is common and irrelevant because book fonts are never
  // loaded. Reject encrypted chapters instead of displaying binary data.
  if (files['META-INF/encryption.xml']) {
    const encrypted = xml(read('META-INF/encryption.xml'))
    if (
      elements(encrypted, 'CipherReference').some((el) =>
        spine.includes(localFile('', el.getAttribute('URI') || '')),
      )
    ) {
      throw new Error('This EPUB contains encrypted chapters. Choose a DRM-free copy.')
    }
  }
  const language = clean(elements(pkg, 'language')[0]?.textContent)
  const title = clean(elements(pkg, 'title')[0]?.textContent)
  const author = elements(pkg, 'creator')
    .map((el) => clean(el.textContent))
    .filter(Boolean)
    .join(', ')
  // Several chapters can live in a single spine document. Keep the fragment
  // alongside each label without allowing navigation outside the archive.
  const labels = new Map<string, Map<string, string>>()
  const copies = new Map<string, number>()
  for (const path of spine) copies.set(path, (copies.get(path) || 0) + 1)
  // Keep one title per section even if a file with a very long list of
  // headings is repeated thousands of times in a malformed spine.
  let extraHeadings = 10_000
  function label(path: string, href: string, title: string) {
    const count = copies.get(path)
    if (!count || !title) return
    const anchor = decode(href.split('#')[1] || '')
    if (!labels.has(path)) labels.set(path, new Map())
    const entries = labels.get(path)!
    if (entries.has(anchor) || (entries.size && extraHeadings < count)) return
    if (entries.size) extraHeadings -= count
    entries.set(anchor, title.slice(0, 150))
  }
  if (nav) {
    const contents = markup(read(nav))
    const toc = Array.from(contents.querySelectorAll('nav')).find(
      (n) => n.getAttribute('epub:type') === 'toc',
    )
    for (const link of (toc || contents).querySelectorAll('a[href]')) {
      const href = link.getAttribute('href') || ''
      label(localFile(nav, href), href, clean(link.textContent))
    }
  }
  if (ncx) {
    const fromNavigation = new Set(labels.keys())
    const contents = markup(read(ncx))
    for (const point of contents.querySelectorAll('navpoint')) {
      const href = point.querySelector('content')?.getAttribute('src') || ''
      const path = localFile(ncx, href)
      if (!fromNavigation.has(path))
        label(path, href, clean(point.querySelector('navlabel')?.textContent))
    }
  }
  const source = (path: string) => {
    if (!files[path] || files[path].length > 8 * MiB)
      throw new Error('This chapter cannot be displayed.')
    return markup(read(path))
  }
  function chapter(path: string, signal?: AbortSignal) {
    const input = source(path)
    const content = document.createDocumentFragment()
    let count = 0
    const image = signal && sectionImages(signal)
    function copy(node: Node, parent: Node, depth: number) {
      if (depth > 96 || ++count > 150_000) throw new Error('This chapter is too large to display.')
      if (node.nodeType === Node.TEXT_NODE) {
        parent.appendChild(document.createTextNode(node.textContent || ''))
        return
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return
      const original = node as Element
      const tag = original.localName.toLowerCase()
      if (drop.has(tag) || original.hasAttribute('hidden')) return
      const id = original.getAttribute('id') || original.getAttribute('name')
      if (tag === 'math' || (tag === 'svg' && !original.querySelector('image'))) {
        appendFigure(parent, staticFigure(original), id)
        return
      }
      if (tag === 'img' || tag === 'image') {
        const src =
          original.getAttribute('src') ||
          original.getAttribute('href') ||
          original.getAttribute('xlink:href') ||
          ''
        const ref = localFile(path, src)
        if (/\.svg$/i.test(ref) && files[ref] && files[ref].length <= MiB) {
          const svg = source(ref).querySelector('svg')
          if (svg) appendFigure(parent, staticFigure(svg), id)
          return
        }
        if (!image || !ref) return
        const alt = original.getAttribute('alt') || ''
        const graphic = files[ref] instanceof Uint8Array ? image(files[ref]) : 'Image unavailable'
        if (typeof graphic === 'string') {
          parent.appendChild(unavailable(graphic, alt, id))
          return
        }
        const element = document.createElement('img')
        element.alt = alt
        element.decoding = 'async'
        // Reserve space before the first seek. Browser decoding can rotate a
        // photograph using its EXIF orientation, so honor the final dimensions.
        element.width = graphic.width
        element.height = graphic.height
        element.onload = () => {
          if (element.naturalWidth === graphic.width && element.naturalHeight === graphic.height) return
          element.width = element.naturalWidth
          element.height = element.naturalHeight
        }
        element.onerror = () => element.replaceWith(unavailable('Image unavailable', alt, id))
        element.src = graphic.url
        appendFigure(parent, element, id)
        return
      }
      let element: HTMLElement | undefined
      if (tags.has(tag)) element = document.createElement(tag)
      if (tag === 'a') {
        const href = original.getAttribute('href') || ''
        const target = spine.indexOf(localFile(path, href))
        if (target >= 0) {
          element = document.createElement('button')
          element.className = 'reader-ref'
          element.dataset.page = String(target + 1)
          element.dataset.anchor = decode(href.split('#')[1] || '')
        }
      }
      if (id) {
        element ||= document.createElement('span')
        element.dataset.anchorId = id
      }
      if (element) {
        const dir = original.getAttribute('dir')
        if (dir === 'ltr' || dir === 'rtl') element.dir = dir
        const lang = original.getAttribute('lang') || original.getAttribute('xml:lang')
        if (lang) element.lang = lang
        if (tag === 'td' || tag === 'th') {
          for (const attr of ['colspan', 'rowspan']) {
            const n = Number(original.getAttribute(attr))
            if (Number.isInteger(n) && n > 1 && n <= 100) element.setAttribute(attr, String(n))
          }
        }
        parent.appendChild(element)
      }
      for (const child of node.childNodes) copy(child, element || parent, depth + 1)
      // Compact XHTML often has no whitespace between a heading and a paragraph.
      // Keep the separation in both the rendered text and the search index.
      const next = node.nextSibling
      if (
        blocks.has(tag) &&
        next &&
        !(next.nodeType === Node.TEXT_NODE && /^\s/.test(next.nodeValue || '')) &&
        !original.parentElement?.closest('pre')
      ) {
        appendBlockBreak(parent)
      }
    }
    for (const child of input.childNodes) copy(child, content, 0)
    return content
  }
  return {
    title,
    author,
    pages: spine.length,
    async thumbnail() {
      if (!cover) {
        const img = source(spine[0]).querySelector('img, image')
        cover = localFile(spine[0], img?.getAttribute('src') || img?.getAttribute('xlink:href') || '')
      }
      const data = files[cover]
      if (!(data instanceof Uint8Array)) return
      const info = raster(data)
      if (typeof info === 'string') return
      const image = await createImageBitmap(imageBlob(data, info))
      try {
        return thumbnailOf(image)
      } finally {
        image.close()
      }
    },
    async outline() {
      const sections: Section[] = []
      for (const [index, path] of spine.entries()) {
        const page = index + 1
        const entries = labels.get(path)
        if (entries) {
          for (const [anchor, title] of entries)
            sections.push({ page, title, anchor: anchor || undefined })
          continue
        }
        let title = ''
        try {
          const fragment = source(path)
          title = clean(
            (fragment.querySelector('h1,h2,h3') || fragment.querySelector('title'))?.textContent,
          )
        } catch {
          // The rest of the book may still be readable.
        }
        sections.push({ page, title: title.slice(0, 150) || 'Section ' + page })
      }
      return sections
    },
    async render(host, page, _width, signal) {
      const fragment = chapter(spine[page - 1], signal)
      if (
        !fragment.textContent?.trim() &&
        !fragment.querySelector('img,svg,math,.reader-missing-image')
      ) {
        throw new Error('This chapter has no readable text or images. Try the next section.')
      }
      if (language) host.lang = language
      host.dir = 'auto'
      host.append(fragment)
      return host
    },
    async text(page) {
      return chapter(spine[page - 1]).textContent || ''
    },
    destroy() {
      /* Object URLs belong to the render signal. */
    },
  }
}
