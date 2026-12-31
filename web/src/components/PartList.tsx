import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'

/** The parts of a long page as links, with the one being read marked. The first `numbered` ones carry their number. */
export default function PartList({ parts, at, numbered = 0 }: { parts: { id: string; title: string }[]; at: number; numbered?: number }) {
  // Where the reader came from stays known, so that the way back is still there.
  const { state } = useLocation()
  const list = useRef<HTMLOListElement>(null)
  // A list longer than its column scrolls along, so that the part being read stays in sight.
  useEffect(() => {
    const column = list.current?.closest('.lesson-side'), part = list.current?.children[at]
    if (!column || !part) return
    const box = column.getBoundingClientRect(), row = part.getBoundingClientRect()
    const over = Math.min(0, row.top - box.top - row.height), under = Math.max(0, row.bottom - box.bottom + row.height)
    column.scrollTop = at === 0 ? 0 : column.scrollTop + over + under
  }, [at])
  return (
    <ol ref={list} className="lesson-parts">
      {parts.map((part, i) => (
        <li key={part.id} data-read={i <= at || undefined}>
          <Link to={`#${part.id}`} state={state} replace aria-current={i === at ? 'location' : undefined}>
            <span className="tabular-nums">{i < numbered ? i + 1 : ''}</span><span>{part.title}</span>
          </Link>
        </li>
      ))}
    </ol>
  )
}
