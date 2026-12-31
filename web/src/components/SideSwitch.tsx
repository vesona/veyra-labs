import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { request } from '../lib/api'
import { usePrefs } from '../lib/prefs'
import { lastPage, useSide, useSystemChange } from '../lib/side'
import { systems } from '../lib/systems'
import { Menu, menuRow } from './NavMenu'
import { cn } from './ui'
import './sideSwitch.css'

type System = (typeof systems)[number]


/**
 * The room for the longest name is always kept, so the bar stays still when another system is chosen. A phone shows the
 * short name.
 */
const Name = ({ of }: { of: System }) => (
  <span className="grid text-left">
    <span className="col-start-1 row-start-1 max-md:hidden">{of.name}</span>
    <span className="col-start-1 row-start-1 md:hidden">{of.short}</span>
    {systems.map((s) => (
      <span key={s.id} aria-hidden className="invisible col-start-1 row-start-1 h-0"><span className="max-md:hidden">{s.name}</span><span className="md:hidden">{s.short}</span></span>
    ))}
  </span>
)

/** The two menus side by side: the operating system the pages are about, and the work that belongs to none. */
export default function SideSwitch() {
  const { prefs } = usePrefs()
  const side = useSide()
  const change = useSystemChange()
  const [ready, setReady] = useState<string[]>([prefs.system])
  useEffect(() => {
    request<{ ready: string[] }>('/api/systems').then((s) => setReady(s.ready), () => {})
  }, [])
  const current = systems.find((s) => s.id === prefs.system) ?? systems[0]
  const inSystem = side === 'system'

  return (
    <div role="group" aria-label="What you are working in" className="sides self-center text-sm font-semibold sm:text-[0.9rem] whitespace-nowrap">
      <div className="side" data-here={inSystem || undefined}>
        {/* From Operations the name leads back to where one was. The arrow beside it always opens the list. */}
        {!inSystem && <Link to={lastPage('system')} className="flex h-full items-center pl-2 sm:pl-3" aria-label={`Back to ${current.name}`}><Name of={current} /></Link>}
        <Menu name="Operating system" panelClass="menu-sides" label={inSystem ? <><span className="sr-only">Operating system: </span><Name of={current} /></> : <span className="sr-only">Operating systems</span>}
          className={cn('flex h-full items-center gap-1 pr-1.5 sm:gap-1.5 sm:pr-2', inSystem ? 'pl-2 sm:pl-3' : 'pl-1 sm:pl-1.5')}>
          {(close) => (
            <ul className="py-1 font-normal" aria-label="Operating systems">
              {systems.map((s) => {
                const can = ready.includes(s.id), here = s.id === current.id
                return (
                  <li key={s.id}>
                    <button type="button" disabled={!can} aria-current={here || undefined}
                      onClick={() => { close(); if (!here || !inSystem) void change(s.id, inSystem ? undefined : here ? lastPage('system') : '/') }}
                      className={cn(menuRow, can ? 'cursor-pointer hover:bg-sunk' : 'opacity-60', here ? 'border-accent bg-sunk' : 'border-transparent')}>
                      <span className="block font-semibold">{s.name}</span>
                      <span className="block text-sm text-muted">{s.note}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Menu>
      </div>
      {(prefs.tabSoc || !inSystem) && (
        <div className="side" data-here={!inSystem || undefined}>
          <Link to={inSystem ? lastPage('operations') : '/operations'} aria-current={!inSystem || undefined} title="Security, networks and the cloud: work that belongs to no one system"
            className="flex h-full items-center px-2 sm:px-3">Operations</Link>
        </div>
      )}
    </div>
  )
}
