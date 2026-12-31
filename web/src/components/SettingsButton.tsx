import { Settings } from 'lucide-react'
import { Link } from 'react-router'
import { Button, cn } from './ui'

/**
 * The way from a small menu or panel to its own part of Settings. It sits at the foot, on the left, so it is found in
 * the same place each time.
 */
export default function SettingsButton({ to, what, onClick, className }: { to: string; what: string; onClick?: () => void; className?: string }) {
  return (
    <Button asChild size="sm" variant="ghost" className={cn('w-fit', className)}>
      <Link to={to} onClick={onClick} title={`Settings for ${what}`}>
        <Settings size={14} aria-hidden /> Settings<span className="sr-only"> for {what}</span>
      </Link>
    </Button>
  )
}
