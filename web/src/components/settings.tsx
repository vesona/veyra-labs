import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { NavLink } from 'react-router'
import { Page, cn } from './ui'
import './lists.css'

const tabs = [
  { to: '/settings', label: 'General' },
  { to: '/settings/appearance', label: 'Appearance' },
  { to: '/settings/advanced', label: 'Advanced' },
  { to: '/settings/storage', label: 'Storage' },
  { to: '/settings/all', label: 'All settings' },
]

/** A settings page: its tabs under the title, and what is on it in a column beside it, as beside a lesson. */
export function SettingsFrame({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  const room = useRef<HTMLDivElement>(null)
  const [parts, setParts] = useState<{ name: string; panel: Element }[]>([])
  const [at, setAt] = useState(0)
  // Read from the page itself, because some parts are there only with a VM or while a search is empty.
  useEffect(() => {
    const read = () => {
      const now = [...room.current!.querySelectorAll('.panel')].flatMap((panel) => {
        const name = panel.querySelector('.panel-head h2')?.textContent
        return name ? [{ name, panel }] : []
      })
      setParts((old) => (old.length === now.length && old.every((o, n) => o.name === now[n].name && o.panel === now[n].panel) ? old : now))
    }
    read()
    const watch = new MutationObserver(read)
    watch.observe(room.current!, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    const look = () => {
      if (scrollY < 4) return setAt(0)
      const foot = innerHeight + scrollY >= document.documentElement.scrollHeight - 4
      setAt(foot ? parts.length - 1 : Math.max(0, parts.findLastIndex(({ panel }) => panel.getBoundingClientRect().top < 128)))
    }
    // Parts grow when their contents arrive, so where they stand is read again then.
    const grown = new ResizeObserver(look)
    grown.observe(room.current!)
    addEventListener('scroll', look, { passive: true })
    return () => { grown.disconnect(); removeEventListener('scroll', look) }
  }, [parts])
  return (
    <Page wide title="Settings" subtitle={subtitle}>
      <nav aria-label="Settings" className="tabs mb-8 flex h-9 gap-3 overflow-x-auto border-b border-line text-sm whitespace-nowrap sm:gap-6 sm:text-base">
        {tabs.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end className={({ isActive }) => cn('flex items-center font-semibold', isActive ? 'text-ink' : 'text-muted hover:text-ink')}>
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <div className="filtered-room">
        <div className="filtered">
          <nav aria-label="On this page" className="page-parts text-sm">
            <p className="label mb-2">On this page</p>
            <ul>
              {parts.map(({ name, panel }, n) => (
                <li key={`${name} ${n}`}><button type="button" className="filter-choice" data-on={n === at || undefined} aria-current={n === at || undefined}
                  onClick={() => panel.scrollIntoView({ block: 'start' })}>{name}</button></li>
              ))}
            </ul>
          </nav>
          <div ref={room} className="max-w-5xl min-w-0">{children}</div>
        </div>
      </div>
    </Page>
  )
}

/** A short row of mutually exclusive options, all visible at once. Native radios keep the keyboard behaviour. */
export function Choice<T extends string | number>({ legend, value, options, onChange }:
  { legend: string; value: T; options: { value: T; label: string; swatch?: string }[]; onChange: (value: T) => void }) {
  // Two groups may share a legend, and radios of one name would then clear each other.
  const name = useId()
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <label key={option.value} className={cn(
            'relative flex cursor-pointer items-center gap-2 transition-colors rounded-[3px] border px-3 py-1 text-[0.9375rem] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
            option.value === value ? 'border-ink bg-sunk font-semibold' : 'border-line text-muted hover:border-rule hover:text-ink')}>
            <input type="radio" className="sr-only" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
            {option.swatch && <span aria-hidden className="h-3 w-3" style={{ background: option.swatch }} />}
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Toggle({ label, help, checked, onChange }: { label: string; help?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block font-semibold">{label}</span>
        {help && <span className="block text-sm text-muted">{help}</span>}
      </span>
    </label>
  )
}
