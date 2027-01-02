import { useLayoutEffect, useState } from 'react'
import { trial } from '../edition'
import type { Book } from '../types'

const key = 'lumen-reading-book'

// A tab keeps its own book while open. New visits can pick up the last
// one, without saving a quotation, a preview, or a second reading position.
function previousBook(books: Book[]) {
  try {
    if (trial) return ''
    const saved = localStorage.getItem(key)
    if (saved !== null) return saved
    // On the first upgrade, honor 2.3's most recent deliberate book opening.
    // Updated timestamps can also mean metadata edits or example dates.
    let latest: Book | undefined
    for (const book of books) {
      if ((book.opened ?? 0) > (latest?.opened ?? 0)) latest = book
    }
    return latest?.id ?? ''
  } catch {
    return ''
  }
}

export function useReadingBook(books: Book[]) {
  const [id, setId] = useState(() => previousBook(books))
  const book = id ? books.find((b) => b.id === id) : undefined
  function remember(next: string) {
    setId(next)
    if (trial) return
    try {
      // An empty value is an explicit choice to browse all books. Never
      // clear a different tab's newer choice when closing this reader.
      const saved = localStorage.getItem(key)
      if (next || saved === null || saved === id) localStorage.setItem(key, next)
    } catch {
      // In-memory navigation still works when browser preferences are blocked.
    }
  }
  useLayoutEffect(() => {
    if (id && !book) remember('')
  }, [id, book])
  return { book, remember }
}
