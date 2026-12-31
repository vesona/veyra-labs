import { Settings } from 'lucide-react'
import { Link } from 'react-router'
import { cn } from './ui'

/**
 * The way from a small menu or panel to its own part of Settings. It sits at the foot, on the left, so it is found in
 * the same place each time.
 */
export default function SettingsButton({ to, what, onClick, className }: { to: string; what: string; onClick?: () => void; className?: string }) {
  return (
    <Link to={to} onClick={onClick} title={`${what} settings`}
      className={cn('inline-flex w-fit items-center gap-1.5 rounded-[3px] border border-line px-2 py-1 text-sm font-semibold text-muted hover:border-rule hover:text-ink', className)}>
      <Settings size={14} aria-hidden /> Settings<span className="sr-only"> for {what}</span>
    </Link>
  )
}
