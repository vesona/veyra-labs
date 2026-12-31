import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { tabs } from '../lib/menus'
import { cn } from './ui'

/** The pages that share a main tab, shown at the top of each of them. */
export default function SectionTabs({ set }: { set: keyof typeof tabs }) {
  const { pathname, search } = useLocation()
  const view = new URLSearchParams(search).get('view')
  // The shift settings belong to the queue without having a tab, and each job of the builder to the builder.
  const here = pathname.startsWith('/builder/') ? '/builder' : view && view !== 'settings' ? `${pathname}?view=${view}` : pathname
  // In a narrow window the row scrolls, and the open page's tab has to be in sight. Only the row moves, not the page.
  const row = useRef<HTMLElement>(null)
  useEffect(() => {
    const tab = row.current?.querySelector('[aria-current]')
    if (tab) row.current!.scrollLeft += Math.max(0, tab.getBoundingClientRect().right - row.current!.getBoundingClientRect().right)
  }, [here])
  return (
    <nav ref={row} aria-label={set} data-layout="sideways" className="tabs mb-8 flex h-9 gap-3 overflow-x-auto border-b border-line text-sm whitespace-nowrap sm:gap-6 sm:text-base">
      {tabs[set].map(([label, to]) => (
        <Link key={to} to={to} aria-current={to === here ? 'page' : undefined}
          className={cn('flex items-center font-semibold', to === here ? 'text-ink' : 'text-muted hover:text-ink')}>
          {label}
        </Link>
      ))}
    </nav>
  )
}
