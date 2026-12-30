import { useAiReady } from '../lib/models'
import { cn } from './ui'

/** What an exercise cannot do without, as the server says it (Exercises/Needs.cs). Nothing means the app is enough. */
export type NeedsKind = 'vm' | 'ai'
type Listed = { needs?: NeedsKind | null }

export const needsName: Record<NeedsKind, string> = { vm: 'Virtual machine only', ai: 'AI only' }
const why: Record<NeedsKind, string> = {
  vm: 'Runs on a real virtual machine (VM) of your own. It is not simulated.',
  ai: 'Needs an AI model that is loaded and ready.',
}

/** The one label for it, wherever something is listed. */
export function NeedsLabel({ needs, className }: { needs?: NeedsKind | null; className?: string }) {
  if (!needs) return null
  return <span title={why[needs]} className={cn('inline-block rounded-[2px] border border-warn/60 px-1.5 text-xs leading-5 font-semibold whitespace-nowrap text-warn', className)}>{needsName[needs]}</span>
}

/** Before starting something that needs a model: says so while none is ready. */
export function AiNeeded({ needs }: Listed) {
  const { ready } = useAiReady()
  if (needs !== 'ai' || ready) return null
  return <p className="note text-sm [--note:var(--warn)]">This one needs an AI model, and none is ready. Choose one with the model button at the top of the page.</p>
}

export type NeedsFilter = '' | 'none' | NeedsKind
export const needsFilterName = (wanted: NeedsFilter) => wanted === '' ? '' : wanted === 'none' ? 'No VM or AI needed' : needsName[wanted]
export const meets = (entry: Listed, wanted: NeedsFilter) => !wanted || (wanted === 'none' ? !entry.needs : entry.needs === wanted)

/** Narrows a list by what its entries need. Not drawn when they all need the same, as it would change nothing. */
export function NeedsSelect({ entries, value, change }: { entries: Listed[]; value: NeedsFilter; change: (next: NeedsFilter) => void }) {
  const found = new Set(entries.map((e) => e.needs ?? 'none'))
  if (found.size < 2 && !value) return null
  const offered = (['none', 'vm', 'ai'] as const).filter((n) => found.has(n) || n === value)
  return (
    <label className="flex items-center gap-2">
      Needs
      <select className="w-48" value={value} onChange={(e) => change(e.target.value as NeedsFilter)}>
        <option value="">Any</option>
        {offered.map((n) => <option key={n} value={n}>{needsFilterName(n)}</option>)}
      </select>
    </label>
  )
}
