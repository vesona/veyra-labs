import { Link, useLocation } from 'react-router'

/** The parts of a long page as links, with the one being read marked. The first `numbered` ones carry their number. */
export default function PartList({ parts, at, numbered = 0 }: { parts: { id: string; title: string }[]; at: number; numbered?: number }) {
  // Where the reader came from stays known, so that the way back is still there.
  const { state } = useLocation()
  return (
    <ol className="lesson-parts">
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
