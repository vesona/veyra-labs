import { Check } from 'lucide-react'
import { useCallback, useSyncExternalStore, type ReactNode } from 'react'
import { Port, type PortState } from './Ports'
import { Block, cn } from './ui'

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

/**
 * Work as short rows, with one of them open as a sheet beside the list (under its row on a narrow screen), so that
 * hundreds can be looked through and the request itself is read before it is taken.
 */
export default function ListAndSheet({ groups, selected, choose, sheet }: {
  groups: { title: string; aside?: ReactNode; rows: Row[] }[]
  selected?: string; choose: (id: string) => void
  /** Draws the open one. Under its row the title is already there. */
  sheet: (id: string, titled: boolean) => ReactNode
}) {
  const beside = useWide()
  const middle = useCallback((box: HTMLDivElement | null) => {
    if (!box) return
    // The sheet's middle stands at the middle of the window, where the eyes are: sticky while the list scrolls, and a
    // space above it where the list starts higher or is too short to scroll.
    const place = () => {
      const tall = box.offsetHeight, start = box.parentElement!.getBoundingClientRect().top + window.scrollY
      box.style.setProperty('--tall', `${tall}px`)
      box.style.marginTop = `${Math.max(0, (window.innerHeight - tall) / 2 - start)}px`
    }
    const watch = new ResizeObserver(place)
    watch.observe(box)
    watch.observe(document.documentElement)
    window.addEventListener('resize', place)
    return () => { watch.disconnect(); window.removeEventListener('resize', place) }
  }, [])
  return (
    <div className="grid gap-x-10 not-last:mb-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-8">
        {groups.map(({ title, aside, rows }) => (
          <Block key={title} flush title={title} aside={aside && <span className="text-sm text-muted">{aside}</span>}>
            <ol className="divide-y divide-line">
              {rows.map((row) => {
                const open = row.id === selected
                return (
                  <li key={row.id} id={`row-${row.id}`} className="[content-visibility:auto] [contain-intrinsic-size:auto_3.75rem]">
                    <button type="button" aria-expanded={beside ? undefined : open} aria-current={open || undefined} onClick={() => choose(row.id)}
                      className={cn('grid w-full cursor-pointer items-baseline', row.state ? 'grid-cols-[1.125rem_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]', 'gap-x-3 px-[1.125rem] py-2.5 text-left',
                        open ? 'bg-sunk shadow-[inset_3px_0_0_var(--accent)]' : 'hover:bg-sunk')}>
                      {row.state && <Port state={row.state} className="translate-y-0.5" />}
                      <span>
                        <span className="block font-serif leading-snug font-semibold">{row.title}</span>
                        <span className="block text-sm text-muted">{row.detail}</span>
                      </span>
                      <span className="text-sm text-muted">{row.status}</span>
                    </button>
                    {!beside && open && <div className="p-3">{sheet(row.id, false)}</div>}
                  </li>
                )
              })}
            </ol>
          </Block>
        ))}
      </div>
      {beside && selected && (
        <div className="min-w-0">
          {/* It comes to rest in the middle of the window, so the eyes stay level while the list goes by. One too tall for that scrolls by itself. */}
          <div ref={middle} className="sticky top-[max(1rem,calc(50vh-var(--tall,50vh)/2))] max-h-[calc(100vh-2rem)] overflow-y-auto" data-lenis-prevent>
            {sheet(selected, true)}
          </div>
        </div>
      )}
    </div>
  )
}
