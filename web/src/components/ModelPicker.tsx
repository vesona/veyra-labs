import { ChevronDown, Cpu } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { request } from '../lib/api'
import { chooseModel, loadModel, modelLabel, refreshModels, shortModelName, unloadModel, useAiReady, useModels, type Model } from '../lib/models'
import ConfirmButton from './ConfirmButton'
import SettingsButton from './SettingsButton'
import { fit, type Machine } from './ModelMemory'
import { Alert, Button, boxed, cn } from './ui'

const gb = (mb: number) => `${(mb / 1024).toFixed(1)} GB`
const LoadingBar = () => <div role="progressbar" aria-label="Loading the model" className="h-1 overflow-hidden bg-line"><div className="lab-progress h-full w-1/3 bg-accent" /></div>

/** Shows the model AI features will use, and switches, loads or unloads it. */
export default function ModelPicker({ placement = 'below', header, text, settings = '/settings#model', children }: {
  placement?: 'below' | 'above'; header?: boolean
  /** What the button says in place of the model's full name. The full name then shows on hover. */
  text?: string
  /** Where the Settings button goes. */
  settings?: string
  /** More choices about the model, under the list. */
  children?: ReactNode
}) {
  const data = useModels()
  const [open, setOpen] = useState(false)
  const [machine, setMachine] = useState<Machine>()
  const [failure, setFailure] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<CSSProperties>()

  // The list hangs from the button's right edge, moved and narrowed as needed to stay inside the window, or inside
  // the lab partner, which clips whatever sticks out of it.
  useLayoutEffect(() => {
    if (!open || !root.current) return
    const place = () => {
      const anchor = root.current!.getBoundingClientRect()
      const panel = root.current!.closest('.partner')?.getBoundingClientRect()
      const low = (panel?.left ?? 0) + 8
      const high = (panel?.right ?? document.documentElement.clientWidth) - 8
      const width = Math.min(22 * parseFloat(getComputedStyle(document.documentElement).fontSize), high - low)
      const left = Math.min(Math.max(anchor.right - width, low), high - width)
      const room = panel && (placement === 'above' ? anchor.top - panel.top : panel.bottom - anchor.bottom) - 8
      setBox({ width, right: anchor.right - left - width, maxHeight: room, overflowY: room ? 'auto' : undefined })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open, placement])

  useEffect(() => {
    if (!open) return
    void refreshModels()
    request<Machine>('/api/machine').then(setMachine, () => {})
    // A confirmation dialog opened from the list is outside it on the page, and must not close it.
    const away = (e: PointerEvent) => {
      const target = e.target as Element
      if (!root.current?.contains(target) && !target.closest('.dialog-panel, .dialog-overlay')) setOpen(false)
    }
    // Escape closes the list and puts the keyboard back on its button. A dialog opened from the list takes it first.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as Element).closest('.dialog-panel')) return
      if (root.current?.contains(document.activeElement)) root.current.querySelector('button')?.focus()
      setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  if (!data) return null
  const chat = data.models.filter((m) => !m.embedding)
  const label = modelLabel(data)
  const full = chat.find((m) => m.key === data.current)?.name ?? data.current

  const run = async (action: () => Promise<void>) => {
    setFailure('')
    try {
      await action()
    } catch (e) {
      setFailure((e as Error).message)
    }
  }
  const load = (m: Model) => run(async () => { await loadModel(m.key); await chooseModel(m.key) })

  return (
    <div ref={root} className={cn('relative flex items-center', header && 'h-(--masthead)')}
      // Inside the lab partner, the first Escape closes this list and not the partner as well.
      onKeyDown={(e) => {
        if (!open || e.key !== 'Escape' || (e.target as Element).closest('.dialog-panel')) return
        e.stopPropagation()
        root.current?.querySelector('button')?.focus()
        setOpen(false)
      }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} title={full ? `${full}. Choose the AI model.` : 'Choose the AI model'}
        className={cn('cursor-pointer hover:text-ink', header ? 'flex items-center gap-2 text-sm font-semibold' : cn(boxed, 'hover:border-rule hover:bg-sunk'), data.ready || header ? 'text-muted' : 'text-warn')}>
        {!text && <Cpu size={16} aria-hidden className={cn(data.current && !data.loading && 'text-good')} />}
        <span className="sr-only">AI model: </span>
        <span className={cn('max-w-44 truncate', header && 'hidden max-2xl:max-w-28 xl:inline')}>{(!data.loading && text) || label}</span>
        {header && <span className="sr-only xl:hidden">{label}</span>}
        <ChevronDown size={14} aria-hidden />
      </button>
      {data.loading && <div className="absolute inset-x-0 bottom-0"><LoadingBar /></div>}
      {open && (
        <div role="dialog" aria-label="AI models" style={box} className={cn('appear absolute right-0 z-40 border border-rule border-t-4 border-t-accent bg-surface p-3 text-left',
          placement === 'above' ? 'bottom-full mb-1' : 'top-full')}>
          {!data.ready && (
            <>
              <p className="mb-2 text-sm text-warn">{data.reason}</p>
              <p className="mb-2 text-sm">A model is the AI itself. A free app such as LM Studio runs it, usually on this computer. Lessons, problems, checks and scores work without one. With one you also get the lab partner, new ticket wording and comments on your writing.</p>
            </>
          )}
          {!data.managed && data.ready && <p className="text-sm text-muted">{data.problem}</p>}
          <ul className="max-h-72 divide-y divide-line overflow-y-auto">
            {chat.map((m) => {
              const loaded = m.instances.length > 0
              const check = !loaded && data.local && machine && m.sizeMb > 0 ? fit(m, machine) : null
              return (
                <li key={m.key} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold" title={m.name}>{shortModelName(m.name)}</p>
                      <p className="text-xs text-muted">{m.sizeMb > 0 && `${gb(m.sizeMb)} · `}{loaded ? 'loaded' : 'not loaded'}{m.key === data.current && ' · in use'}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {data.loading === m.key ? <span role="status" className="text-xs text-muted">Loading…</span>
                        : loaded ? (
                          <>
                            {m.key !== data.current && <Button type="button" size="sm" onClick={() => void run(() => chooseModel(m.key))}>Use</Button>}
                            {data.managed && <Button type="button" size="sm" variant="secondary" onClick={() => void run(() => unloadModel(m.instances[0]))}>Unload</Button>}
                          </>
                        ) : !data.managed ? null
                        : check && check.level !== 'ok' && !data.loading ? (
                          <ConfirmButton size="sm" title={`Load ${m.name}?`} confirm="Load anyway" description={check.text}
                            action={async () => { void load(m) }}>Load</ConfirmButton>
                        ) : <Button type="button" size="sm" variant="secondary" disabled={!!data.loading} onClick={() => void load(m)}>Load</Button>}
                    </div>
                  </div>
                  {data.loading === m.key && <div className="mt-1"><LoadingBar /></div>}
                  {check && check.level !== 'ok' && <p className={cn('text-xs', check.level === 'bad' ? 'text-bad' : 'text-warn')}>{check.text}</p>}
                </li>
              )
            })}
          </ul>
          <Alert>{failure}</Alert>
          {children && data.ready && <div className="mt-2 border-t border-line pt-2">{children}</div>}
          <SettingsButton to={settings} what="the AI server" onClick={() => setOpen(false)} className="mt-2" />
        </div>
      )}
    </div>
  )
}

/** Says why an AI action is unavailable, with the picker to fix it. */
export function ModelNeeded({ placement }: { placement?: 'below' | 'above' }) {
  const { ready, reason } = useAiReady()
  if (ready) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="status" className="text-sm text-warn">{reason}</p>
      <ModelPicker placement={placement} />
    </div>
  )
}
