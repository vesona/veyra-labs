import { Settings } from 'lucide-react'
import { Link } from 'react-router'
import { Button, cn } from './ui'

/**
 * The way from a small menu or panel to its own part of Settings. It sits at the foot, on the left, so it is found in
 * the same place each time.
 */
export default function SettingsButton({ to, what, variant = 'ghost', className, onClick }: { to: string; what: string; variant?: 'ghost' | 'bare'; className?: string; onClick?: () => void }) {
  return (
    <Button asChild size="sm" variant={variant} className={cn('w-fit', className)}>
      <Link to={to} onClick={onClick} title={`Settings for ${what}`}>
        <Settings size={14} aria-hidden /> <span className="@max-md:sr-only">Settings</span><span className="sr-only"> for {what}</span>
      </Link>
    </Button>
  )
}
