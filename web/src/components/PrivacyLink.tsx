import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from './ui'

/** One quiet line beside an action that stores or sends something, with the part of the privacy page about it. */
export default function PrivacyLink({ about, className, children }: { about: 'storage' | 'online' | 'ai' | 'vms' | 'scripts'; className?: string; children: ReactNode }) {
  return (
    <p className={cn('text-sm text-muted', className)}>
      {children} <Link to={`/settings/privacy#${about}`} className="link">Privacy and data</Link>
    </p>
  )
}
