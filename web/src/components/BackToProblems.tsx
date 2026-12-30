import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'

/** The way back to the list a job was chosen from. Problems, unless it says another. */
export default function BackToProblems({ to = '/problems', name = 'Problems' }: { to?: string; name?: string }) {
  return (
    <nav aria-label="Back" className="mb-3">
      <Link to={to} className="-ml-1 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ChevronLeft size={16} aria-hidden />{name}
      </Link>
    </nav>
  )
}
