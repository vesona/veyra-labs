import { Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from './ui'

/** What stands beside the title of every page with a list: the way to all practice, and the one thing that can be made there. */
export default function ListActions({ find = '/practice', make }: { /** The practice this page is about. */ find?: string; make?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <Link to={find} className="link text-sm">Find practice of every kind</Link>
      {make}
    </div>
  )
}

export function MakeButton({ to, onClick, children }: { to?: string; onClick?: () => void; children: ReactNode }) {
  const inside = <><Plus size={16} aria-hidden /> {children}</>
  return to ? <Button asChild><Link to={to}>{inside}</Link></Button> : <Button onClick={onClick}>{inside}</Button>
}
