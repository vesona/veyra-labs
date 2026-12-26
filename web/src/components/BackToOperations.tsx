import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'

/** The way back from security, network operations and the builder to the page that offers all three. */
export default function BackToOperations() {
  return (
    <nav aria-label="Back" className="mb-3">
      <Link to="/operations" className="-ml-1 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ChevronLeft size={16} aria-hidden />SOC and NOC
      </Link>
    </nav>
  )
}
