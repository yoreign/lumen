import { type ReactNode, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export function PageButtons({
  label,
  page,
  total,
  jump,
}: {
  label: string
  page: number
  total: number
  jump: (page: number) => void
}) {
  if (total < 2) return null
  return (
    <nav className="page-buttons" aria-label={label}>
      <button
        type="button"
        className="icon-btn"
        aria-label={'Previous page of ' + label}
        disabled={page === 0}
        onClick={() => jump(page - 1)}
      >
        <ChevronLeft size={16} />
      </button>
      <span aria-live="polite">
        {page + 1} / {total}
      </span>
      <button
        type="button"
        className="icon-btn"
        aria-label={'Next page of ' + label}
        disabled={page + 1 === total}
        onClick={() => jump(page + 1)}
      >
        <ChevronRight size={16} />
      </button>
    </nav>
  )
}

export function Paged<T>({
  label,
  items,
  children,
  size = 30,
}: {
  label: string
  items: T[]
  children: (item: T) => ReactNode
  size?: number
}) {
  const [index, set] = useState(0)
  const total = Math.ceil(items.length / size)
  const page = Math.max(0, Math.min(index, total - 1))
  return (
    <>
      <PageButtons label={label} page={page} total={total} jump={set} />
      {items.slice(page * size, (page + 1) * size).map(children)}
    </>
  )
}
