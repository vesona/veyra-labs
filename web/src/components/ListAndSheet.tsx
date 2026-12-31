import { Check, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react'
import { useRemembered } from '../lib/remember'
import { Port, type PortState } from './Ports'
import { cn } from './ui'
import './lists.css'

const wide = '(min-width: 1024px)'
/** Whether a sheet has room beside its list. */
export const useWide = () => useSyncExternalStore((changed) => {
  const query = window.matchMedia(wide)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}, () => window.matchMedia(wide).matches)

export type Row = { id: string; /** Left out where nothing is kept of how it went. */ state?: PortState; title: string; detail: ReactNode; /** At the end of the row, in words. */ status?: ReactNode }

/** The words for work that is open, done or only tried. */
export const RowStatus = ({ open, done, tried }: { open?: boolean; /** Such as Solved. */ done?: string | false; tried?: boolean }) =>
  open ? <span className="font-semibold text-warn">In progress</span>
    : done ? <span className="inline-flex items-center gap-1 font-semibold text-good"><Check size={14} strokeWidth={3} aria-hidden /> {done}</span>
      : tried ? <>Tried</> : null

export type Group = { title: string; aside?: ReactNode; rows: Row[]; /** Shut until asked for. */ shut?: boolean }

/**
 * Work as short rows, with one of them open as a sheet beside the list (under its row on a narrow screen), so that
 * hundreds can be looked through and the request itself is read before it is taken. The groups fold.
 */
export default function ListAndSheet({ name, count, groups, selected, choose, sheet, empty, all }: {
  /** Under which it is kept which groups are open. */ name: string
  /** How many are listed, in words. */ count?: string
  groups: Group[]; selected?: string; choose: (id: string) => void
  /** Draws the open one. Under its row the title is already there. */
  sheet: (id: string, titled: boolean) => ReactNode
  /** Said when there are no rows. */ empty?: ReactNode
  /** Every group is open: what a search found is never behind a fold. */ all?: boolean
}) {
  const beside = useWide()
  const [folds, setFolds] = useRemembered<Record<string, boolean>>(`${name}.folds`, {})
  // The frame reaches from where it starts to the foot of the window.
  const frame = useCallback((box: HTMLDivElement | null) => {
    if (!box) return
    const place = () => {
      // By layout, not by where it is drawn: the page may still be moving in.
      let from = 0
      for (let at: HTMLElement | null = box; at; at = at.offsetParent as HTMLElement | null) from += at.offsetTop
      box.style.setProperty('--from', `${from + 1}px`)
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(document.documentElement)
    for (const above of [...box.parentElement!.children, ...document.querySelectorAll('.filter-column')]) if (above !== box) watch.observe(above)
    return () => watch.disconnect()
  }, [])
  // Coming back to the page, the open one is in sight in a long list. The page itself stays where it is.
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = scroller.current?.querySelector<HTMLElement>('[aria-current]'), room = scroller.current
    if (row && room && row.getBoundingClientRect().bottom > room.getBoundingClientRect().bottom) room.scrollTop += row.getBoundingClientRect().top - room.getBoundingClientRect().top - room.clientHeight / 3
  }, [])
  const isOpen = ({ title, rows, shut }: Group) => all || (folds[title] ?? (!shut || rows.some((r) => r.id === selected)))
  const most = groups.filter(isOpen).length > groups.length / 2
  const step = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const stops = [...scroller.current!.querySelectorAll<HTMLElement>('.work-fold, .work-row')]
    const next = stops[stops.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1)]
    if (!next || !stops.includes(document.activeElement as HTMLElement)) return
    event.preventDefault()
    next.focus()
  }

  return (
    <div ref={frame} className="work">
      <div className="work-room">
        <div ref={scroller} className="work-list" data-lenis-prevent={beside || undefined} onKeyDown={step}>
          {!groups.length && <div className="p-5 text-muted" role="status">{empty}</div>}
          {(count || !all && groups.length > 3) && (
            <p className="flex min-h-8 items-center gap-4 px-[1.125rem] text-sm text-muted">
              <span role="status" className="flex-1 tabular-nums">{count}</span>
              {!all && groups.length > 3 && <button type="button" className="link cursor-pointer" onClick={() => setFolds(Object.fromEntries(groups.map((g) => [g.title, !most])))}>{most ? 'Close all' : 'Open all'}</button>}
            </p>
          )}
          {groups.map(({ title, aside, rows, shut }) => {
            const open = isOpen({ title, rows, shut })
            return (
              <section key={title} aria-label={title} className="work-group">
                <h2><button type="button" className="work-fold" aria-expanded={open} onClick={() => setFolds({ ...folds, [title]: !open })} disabled={all}>
                  <ChevronRight size={16} aria-hidden /><b>{title}</b>{aside && <span>{aside}</span>}
                </button></h2>
                {open && <ol className="py-1">
                  {rows.map((row) => {
                    const chosen = row.id === selected
                    return (
                      <li key={row.id} id={`row-${row.id}`} className="[content-visibility:auto] [contain-intrinsic-size:auto_3.75rem]">
                        <button type="button" aria-expanded={beside ? undefined : chosen} aria-current={chosen || undefined} onClick={() => choose(row.id)}
                          className={cn('work-row grid w-full cursor-pointer items-baseline', row.state ? 'grid-cols-[1.125rem_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]', 'gap-x-3 px-[1.125rem] py-2.5 text-left',
                            chosen ? 'bg-sunk shadow-[inset_3px_0_0_var(--accent)]' : 'hover:bg-sunk')}>
                          {row.state && <Port state={row.state} className="translate-y-0.5" />}
                          <span>
                            <span className="block font-serif leading-snug font-semibold">{row.title}</span>
                            <span className="block text-sm text-muted">{row.detail}</span>
                          </span>
                          <span className="text-sm text-muted">{row.status}</span>
                        </button>
                        {!beside && chosen && <div className="p-3">{sheet(row.id, false)}</div>}
                      </li>
                    )
                  })}
                </ol>}
              </section>
            )
          })}
        </div>
        {beside && (
          <div className="work-open" data-lenis-prevent>
            {selected && sheet(selected, true)}
          </div>
        )}
      </div>
    </div>
  )
}
