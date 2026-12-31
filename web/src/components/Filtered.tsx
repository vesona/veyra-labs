import { ArrowDownUp, ChevronRight, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { useRemembered } from '../lib/remember'
import { useRemembered as useKeptOpen } from './disclosure'
import { Menu, menuRow } from './NavMenu'
import { SearchField, cn } from './ui'
import './lists.css'

/** Whether a text has every word typed, in any order. */
export function hasWords(text: string, typed: string) {
  const lower = text.toLowerCase()
  return typed.toLowerCase().split(/\s+/).every((word) => lower.includes(word))
}

/** One way to narrow a list, such as its topic. An entry can count under several choices. */
export type Facet<T> = {
  id: string; name: string
  of: (entry: T) => string | string[]
  /** The choices in the order to show them. Without it they are the values found, the largest first. */
  options?: { id: string; name: string }[]
  /** Only one choice at a time. */ one?: boolean
  /** Turns what a link says into a choice. */ read?: (value: string) => string
}
/** A way to put the list in order. It says which groups stand in it, so that the headings fit the order. */
export type Sort<T> = { id: string; name: string; groups: (entries: T[]) => { title: string; entries: T[] }[] }
type Picks = Record<string, string[]>
const list = (value: string | string[]) => typeof value === 'string' ? [value] : value

/** A choice to tick, with how many entries it would show. */
export type Choice = { id: string; name: string; count?: number; on: boolean }
export type Narrowed<T> = {
  shown: T[]; total: number; typed: string; setTyped: (text: string) => void
  /** Anything chosen or typed. */ active: boolean; clear: () => void
  menus: { facet: Facet<T>; choices: Choice[] }[]; toggle: (facet: Facet<T>, id: string) => void
  /** The list in its order, under its headings. */ groups: { title: string; entries: T[] }[]
  /** The orders there are, the usual one first. */ sorts: Sort<T>[]; sort: string; setSort: (id: string) => void; /** In its usual order. */ usual: boolean
}

/**
 * The filters of a list, kept while the browser tab is open. Choices of one menu add up, and menus narrow each other.
 * Each choice is counted with everything else as it stands. One that nothing in the whole list has is left out.
 */
export function useFilters<T extends { id: string }>(name: string, all: T[], facets: Facet<T>[], { text, sorts, start = {}, found, links }: {
  /** The usual order first. */ sorts: Sort<T>[]
  /** What a person can see of an entry, for the search box. */ text: (entry: T) => string
  /** What is chosen until something else is. */ start?: Picks
  /** The answer of a search by meaning, best first. It takes the place of the typed words. */ found?: string[]
  /** A link to the page may carry choices, such as ?topic=networking. "any" clears one. */ links?: boolean
}): Narrowed<T> {
  const [kept, setPicks] = useRemembered<Picks>(`${name}.filters`, start)
  const [typed, setTyped] = useRemembered(`${name}.find`, '')
  const [order, setOrder] = useRemembered(`${name}.sort`, sorts[0].id)
  const sort = sorts.find((x) => x.id === order) ?? sorts[0]
  // The entry a link points to stays in view whatever was typed.
  const linked = useLocation().hash.slice(1)

  const [search, setSearch] = useSearchParams()
  const asked = links ? facets.filter((f) => search.has(f.id)) : []
  const wanted = asked.map((f) => `${f.id}=${search.get(f.id)}`).join('&')
  useEffect(() => {
    if (!wanted) return
    const given = asked.map((f) => [f.id, search.get(f.id) === 'any' ? [] : [f.read?.(search.get(f.id)!) ?? search.get(f.id)!]])
    setPicks({ ...start, ...Object.fromEntries(given) })
    setTyped('')
    const rest = new URLSearchParams(search)
    for (const f of asked) rest.delete(f.id)
    setSearch(rest, { replace: true, preventScrollReset: true })
  }, [wanted]) // eslint-disable-line react-hooks/exhaustive-deps

  const base = found ? found.flatMap((id) => all.find((e) => e.id === id) ?? []) : all
  const said = found || !typed.trim() ? base : base.filter((e) => e.id === linked || hasWords(text(e), typed.trim()))
  const values = facets.map((f) => {
    const here = new Map<string, number>()
    for (const value of all.flatMap((e) => list(f.of(e)))) here.set(value, (here.get(value) ?? 0) + 1)
    const options = f.options?.filter((o) => here.has(o.id))
      ?? [...here.keys()].filter(Boolean).sort((a, b) => here.get(b)! - here.get(a)! || a.localeCompare(b)).map((id) => ({ id, name: id }))
    // A choice kept from another system that this list does not have narrows nothing.
    return { facet: f, options, picks: (kept[f.id] ?? []).filter((id) => options.some((o) => o.id === id)) }
  })
  const meets = (entry: T, but?: Facet<T>) => values.every(({ facet, picks }) => facet === but || !picks.length || list(facet.of(entry)).some((v) => picks.includes(v)))
  const shown = said.filter((e) => meets(e))
  return {
    shown, groups: sort.groups(shown).filter((g) => g.entries.length), sorts, sort: sort.id, setSort: setOrder, usual: sort === sorts[0], total: all.length, typed, setTyped,
    active: !!found || !!typed.trim() || values.some((v) => v.picks.length),
    clear: () => { setTyped(''); setPicks({}) },
    menus: values.filter((v) => v.options.length > 1).map(({ facet, options, picks }) => {
      const others = said.filter((e) => meets(e, facet)).flatMap((e) => list(facet.of(e)))
      return { facet, choices: options.map((o) => ({ ...o, count: others.filter((v) => v === o.id).length, on: picks.includes(o.id) })) }
    }),
    toggle: (facet, id) => setPicks((now) => {
      const on = now[facet.id] ?? []
      return { ...now, [facet.id]: on.includes(id) ? on.filter((x) => x !== id) : facet.one ? [id] : [...on, id] }
    }),
  }
}

/** How many are shown, in words. */
export const countOf = <T,>({ shown, total }: Narrowed<T>, what: string) => {
  const named = total === 1 ? what.replace(/s$/, '') : what
  return shown.length === total ? `${total} ${named}` : `${shown.length} of ${total} ${named}`
}

/** A list with its filters beside it, the search box and the order above it, and what is chosen as tags under those. */
export default function Filtered<T extends { id: string }>({ filters, what, example, search, children }: {
  filters: Narrowed<T>; /** What is listed, such as "problems". */ what: string; example?: string
  /** Another search box, which puts the order beside its field. */ search?: (sort: ReactNode) => ReactNode; children: ReactNode
}) {
  const { menus, toggle, typed, setTyped, active, clear } = filters
  const groups = menus.map(({ facet, choices }) => ({ id: facet.id, name: facet.name, choices, one: facet.one, toggle: (id: string) => toggle(facet, id) }))
  const chosen = groups.flatMap((g) => g.choices.filter((c) => c.on).map((c) => ({ ...c, group: g })))
  const sort = <SortMenu {...filters} />
  return (
    <FilterColumn groups={groups}>
      <div role="group" aria-label="Search and order" className="filter-bar">
        {search?.(sort) ?? (
          <div className="flex gap-2">
            <SearchField className="min-w-0 flex-1" aria-label={`Search ${what}`} placeholder={`Search ${what}${example ? `, such as: ${example}` : ''}`} value={typed} maxLength={200}
              onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setTyped('') }} />
            {sort}
          </div>
        )}
        {active && (
          <div className="filter-chosen">
            {chosen.map((c) => (
              <button key={`${c.group.id} ${c.id}`} type="button" className="filter-chip" aria-label={`Remove the filter ${c.name}`} onClick={() => c.group.toggle(c.id)}>
                {c.name}<X size={14} aria-hidden />
              </button>
            ))}
            <button type="button" className="link cursor-pointer" onClick={clear}>Clear</button>
          </div>
        )}
      </div>
      {children}
    </FilterColumn>
  )
}

function SortMenu<T>({ sorts, sort, setSort }: Pick<Narrowed<T>, 'sorts' | 'sort' | 'setSort'>) {
  return (
    <Menu name="Sort" className="sort-button" panelClass="sort-panel" label={<><ArrowDownUp size={16} aria-hidden /><span className="sr-only sm:not-sr-only">Sort: </span><span className="sort-name">{sorts.find((s) => s.id === sort)?.name}</span></>}>
      {(close) => sorts.map((s) => (
        <button key={s.id} type="button" aria-pressed={s.id === sort} className={cn(menuRow, 'cursor-pointer hover:bg-sunk', s.id === sort ? 'border-accent font-semibold' : 'border-transparent')}
          onClick={() => { setSort(s.id); close() }}>{s.name}</button>
      ))}
    </Menu>
  )
}

export type FilterGroup = { id: string; name: string; choices: Choice[]; one?: boolean; toggle: (id: string) => void }

/**
 * What narrows a page, as a quiet column beside it, in the way "In this lesson" stands beside a lesson. Without room for
 * the column it folds into one line above the page.
 */
export function FilterColumn({ groups, children }: { groups: FilterGroup[]; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const on = groups.reduce((n, g) => n + (g.one ? 0 : g.choices.filter((c) => c.on).length), 0)
  // A list too short to narrow has the whole width.
  if (!groups.length) return children
  return (
    <div className="filtered-room">
      <div className="filtered">
        <aside aria-label="Filters" className="filter-column" data-lenis-prevent>
          <h2 className="label">Filters</h2>
          <button type="button" className="filter-line" aria-expanded={open} onClick={() => setOpen(!open)}>
            <SlidersHorizontal size={16} aria-hidden /><span>Filters</span>{on > 0 && <span className="filter-count">{on}</span>}<ChevronRight size={16} aria-hidden />
          </button>
          {/* The first three say what the work is and how hard. The special ones wait folded. */}
          <div className="filter-groups" data-open={open || undefined}>{groups.map((g, i) => <Choices key={g.id} group={g} shut={i > 2 && !g.choices.some((c) => c.on)} />)}</div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  )
}

/** How many choices of a long group are shown before the rest is asked for. */
const FIRST = 7

function Choices({ group: { id, name, choices, one, toggle }, shut }: { group: FilterGroup; shut: boolean }) {
  const [open, setOpen] = useKeptOpen(`filters.${id}`, !shut)
  const [all, setAll] = useState(false)
  const long = choices.length > FIRST + 2
  return (
    <section>
      <h3>
        <button type="button" className="filter-fold" aria-expanded={open} onClick={() => setOpen(!open)}>{name}<ChevronRight size={14} aria-hidden /></button>
      </h3>
      {open && (
        <>
          <ul aria-label={name}>
            {choices.filter((c, i) => all || !long || i < FIRST || c.on).map((c) => (
              <li key={c.id}>
                <label className="filter-choice" data-on={c.on || undefined}>
                  <input type={one ? 'radio' : 'checkbox'} name={`filter-${id}`} checked={c.on} disabled={c.count === 0 && !c.on} onChange={() => toggle(c.id)} />
                  <span>{c.name}</span><span className="tabular-nums">{c.count}</span>
                </label>
              </li>
            ))}
          </ul>
          {long && <button type="button" className="filter-more link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${choices.length}`}</button>}
        </>
      )}
    </section>
  )
}
