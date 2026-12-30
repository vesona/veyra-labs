import { Check } from 'lucide-react'
import { useSyncExternalStore, type ReactNode } from 'react'
import { Port, type PortState } from './Ports'
import { Block, cn } from './ui'

const wide = '(min-width: 1024px)'
/** Whether a sheet has room beside its list. */
export const useWide = () => useSyncExternalStore((changed) => {
  const query = window.matchMedia(wide)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}, () => window.matchMedia(wide).matches)

export type Row = { id: string; state: PortState; title: string; detail: ReactNode; /** At the end of the row, in words. */ status?: ReactNode }

/** The words for work that is open, done or only tried. */
export const RowStatus = ({ open, done, tried }: { open?: boolean; /** Such as Solved. */ done?: string | false; tried?: boolean }) =>
  open ? <span className="font-semibold text-warn">In progress</span>
    : done ? <span className="inline-flex items-center gap-1 font-semibold text-good"><Check size={14} strokeWidth={3} aria-hidden /> {done}</span>
      : tried ? <>Tried</> : null

/**
 * Work as short rows, with one of them open as a sheet beside the list (under its row on a narrow screen), so that
 * hundreds can be looked through and the request itself is read before it is taken.
 */
export default function ListAndSheet({ groups, selected, choose, sheet, below }: {
  groups: { title: string; aside?: ReactNode; rows: Row[] }[]
  selected?: string; choose: (id: string) => void
  /** Draws the open one. Under its row the title is already there. */
  sheet: (id: string, titled: boolean) => ReactNode
  /** Under the sheet, where it has the space beside the list. */
  below?: ReactNode
}) {
  const beside = useWide()
  return (
    <div className="grid gap-x-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-8">
        {groups.map(({ title, aside, rows }) => (
          <Block key={title} title={title} aside={aside && <span className="text-sm text-muted">{aside}</span>}>
            <ol>
              {rows.map((row) => {
                const open = row.id === selected
                return (
                  <li key={row.id} id={`row-${row.id}`} className="[content-visibility:auto] [contain-intrinsic-size:auto_3.75rem]">
                    <button type="button" aria-expanded={beside ? undefined : open} aria-current={open || undefined} onClick={() => choose(row.id)}
                      className={cn('grid w-full cursor-pointer grid-cols-[1.125rem_minmax(0,1fr)_auto] items-baseline gap-x-3 rounded-[3px] px-3 py-2.5 text-left',
                        open ? 'bg-surface shadow-[inset_3px_0_0_var(--accent)]' : 'hover:bg-sunk')}>
                      <Port state={row.state} className="translate-y-0.5" />
                      <span>
                        <span className="block font-serif leading-snug font-semibold">{row.title}</span>
                        <span className="block text-sm text-muted">{row.detail}</span>
                      </span>
                      <span className="text-sm text-muted">{row.status}</span>
                    </button>
                    {!beside && open && sheet(row.id, false)}
                  </li>
                )
              })}
            </ol>
          </Block>
        ))}
      </div>
      {beside && selected && (
        <div className="min-w-0">
          <div className="sticky top-4 max-h-[calc(100vh-2rem)] space-y-8 overflow-y-auto" data-lenis-prevent>
            {sheet(selected, true)}
            {below}
          </div>
        </div>
      )}
    </div>
  )
}
