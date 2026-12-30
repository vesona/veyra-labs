import { useRef, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'

/** Where somebody was reading when they followed a link to a lesson. */
export type CameFrom = { title: string; to: string }

/** `[the SSH lesson](/learn/rhcsa-ssh)` in any text of the app. Splitting by it leaves the words at 1 of 3 and the address at 2. */
export const LESSON_LINK = /\[([^\]]+)\]\((\/learn\/[\w-]+)\)/

/** A lesson named in a text. Beside open work it opens in a tab of its own; anywhere else it takes along the way back. */
export function LessonLink({ to, children }: { to: string; children: ReactNode }) {
  const at = useLocation(), navigate = useNavigate(), link = useRef<HTMLAnchorElement>(null)
  if (/^\/(attempts|cloud|networks|security|winserver)\/./.test(at.pathname)) return <Link to={to} target="_blank" rel="noreferrer" className="link">{children}</Link>
  return (
    <Link ref={link} to={to} className="link" onClick={(e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return
      e.preventDefault()
      const part = link.current?.closest('[id^="part-"]')?.id
      const from: CameFrom = { title: document.querySelector('h1')?.textContent ?? 'where you were', to: at.pathname + at.search + (part ? `#${part}` : '') }
      navigate(to, { state: { from } })
    }}>{children}</Link>
  )
}

/** Any text with its lesson links made real; `rest` draws what is between them. */
export const withLessons = (text: string, rest: (text: string) => ReactNode) => {
  const parts = text.split(LESSON_LINK)
  return parts.length === 1 ? rest(text) : parts.map((part, i) => i % 3 === 0 ? <span key={i}>{rest(part)}</span> : i % 3 === 1 ? <LessonLink key={i} to={parts[i + 1]}>{rest(part)}</LessonLink> : null)
}
