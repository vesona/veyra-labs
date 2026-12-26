import { SlidersHorizontal } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { Button } from './ui'

/**
 * The narrowing controls of a list, out of sight until asked for. `chosen` names what is set (empty for unset), so
 * a list that is narrowed always says so, open or closed. `search` places the toggle at the end of its own row.
 */
export default function Filters({ search, chosen, clear, children }:
  { search: (toggle: ReactNode) => ReactNode; chosen: string[]; clear: () => void; children: ReactNode }) {
  const set = chosen.filter(Boolean)
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <>
      {search(
        <Button type="button" variant="secondary" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <SlidersHorizontal size={16} aria-hidden /> Filters{set.length > 0 && ` (${set.length})`}
        </Button>,
      )}
      <div id={id} hidden={!open} className="appear mt-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-muted">
          {children}
          {set.length > 0 && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
        </div>
      </div>
      {!open && set.length > 0 && (
        <p className="mt-2 text-sm text-muted">{set.join(' · ')} <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button></p>
      )}
    </>
  )
}
