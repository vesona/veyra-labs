import { FolderOpen } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import ClearData, { browserTotal, size } from '../components/ClearData'
import ConfirmButton from '../components/ConfirmButton'
import CopyButton from '../components/CopyButton'
import ProgressTransfer from '../components/ProgressTransfer'
import { SettingsFrame } from '../components/settings'
import { Alert, Badge, Button, Loading, Section } from '../components/ui'
import { post, request, useApi } from '../lib/api'

type Item = {
  id: string; group: 'data' | 'vms' | 'files'; name: string; folder: string; bytes: number; note: string; tags: string[]
  removable: boolean; lost: string; ours: boolean; memoryMb: number; processors: number; running: boolean
}
type Report = {
  vmFolder: string; items: Item[]
  totals: { id: string; label: string; bytes: number }[]
  computer: { appMemoryBytes: number; memoryMb: number; processors: number; diskFreeMb: number }
}

const gb = (mb: number) => `${Number((mb / 1024).toFixed(1))} GB`
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** One line of a list of sizes. The size keeps its own column, however long the name is. */
function Line({ name, value, strong }: { name: ReactNode; value: string; strong?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4">
      <span className={strong ? 'font-semibold' : undefined}>{name}</span>
      <span className="whitespace-nowrap tabular-nums">{value}</span>
    </div>
  )
}

/** What Veyra Labs keeps on this computer and what it uses, with what is safe to remove. */
export default function StoragePage() {
  const report = useApi<Report>('/api/storage')
  const [failure, setFailure] = useState('')
  const data = report.data
  if (!data) return <Loading error={report.error} />

  const open = async (id: string) => {
    setFailure('')
    try {
      await post('/api/storage/open', { id })
    } catch (e) {
      setFailure((e as Error).message)
    }
  }

  const rows = (items: Item[], label: string) => (
    <ul className="mt-3 divide-y divide-line border-t border-line first:mt-0 first:border-t-0 empty:hidden" aria-label={label}>
      {items.map((item) => (
        <li key={item.id} className="py-3">
          <Line value={item.folder ? size(item.bytes) : ''} name={
            <span className="flex flex-wrap items-baseline gap-x-2">
              <b className="min-w-0 break-words">{item.name}</b>
              {item.running && <Badge>On</Badge>}
              {item.tags.map((tag) => <Badge key={tag}>{tag}</Badge>)}
            </span>} />
          {item.memoryMb > 0 && (
            <p className="text-sm">Can use up to {gb(item.memoryMb)} of memory and {count(item.processors, 'processor')} while on.</p>
          )}
          {item.folder && (
            <p className="flex items-center gap-1 text-xs text-muted">
              <span className="min-w-0 break-all">{item.folder}</span><CopyButton text={item.folder} what={`folder of ${item.name}`} />
            </p>
          )}
          <p className="max-w-[68ch] text-sm text-muted">{item.note}</p>
          {item.folder && (
            <div className="mt-2 flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => void open(item.id)}><FolderOpen size={14} /> Open folder</Button>
              {item.removable && (
                <ConfirmButton variant="danger" size="sm" title={`Remove ${item.name}?`} confirm="Remove"
                  description={`${item.lost} This frees ${size(item.bytes)} and cannot be undone.`}
                  action={async () => report.setData(await request<Report>('/api/storage/remove', 'POST', { id: item.id, confirmed: true }))}>
                  Remove
                </ConfirmButton>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  )

  const of = (group: Item['group']) => data.items.filter((i) => i.group === group)
  const machines = of('vms')
  const mine = machines.filter((i) => i.ours)
  const others = machines.filter((i) => !i.ours)
  const on = mine.filter((i) => i.running)
  const sum = (items: Item[], value: (i: Item) => number) => items.reduce((total, i) => total + value(i), 0)
  const files = of('files')
  const kept = files.filter((i) => i.ours)
  const images = files.filter((i) => !i.ours)
  const browser = browserTotal()
  const { computer } = data

  return (
    <SettingsFrame subtitle="What Veyra Labs keeps on this computer, and what it uses.">
      <Alert>{failure}</Alert>
      <Section title="In total">
        <ul className="max-w-md space-y-1" aria-label="Space used">
          {data.totals.filter((t) => t.bytes > 0).map((t) => <li key={t.id}><Line name={t.label} value={size(t.bytes)} /></li>)}
          <li className="border-t border-line pt-1"><Line strong name="All of it" value={size(data.totals.reduce((total, t) => total + t.bytes, 0))} /></li>
        </ul>
        <div className="mt-4 max-w-[68ch] space-y-1">
          <p>
            The app is using {size(computer.appMemoryBytes)} of memory now.{' '}
            {on.length === 0 ? 'None of its VMs is on.'
              : `${count(on.length, 'VM')} of its own ${on.length === 1 ? 'is' : 'are'} on, allowed up to ${gb(sum(on, (i) => i.memoryMb))} of memory and ${count(sum(on, (i) => i.processors), 'processor')}.`}
          </p>
          <p className="text-muted">
            {computer.memoryMb > 0 && `This computer has ${gb(computer.memoryMb)} of memory and ${count(computer.processors, 'processor')}. `}
            {computer.diskFreeMb > 0 && `${gb(computer.diskFreeMb)} is free on the drive with your data.`}
          </p>
          <p className="text-sm text-muted">AI models belong to your AI program, so they are not counted here.</p>
        </div>
      </Section>

      <Section title="Virtual machines">
        <p className="max-w-[68ch] text-muted">
          The VMs Veyra Labs made or was given. It never deletes one: do that in VMware, with Manage, then Delete from Disk. Anything
          saved only on that VM is lost with it.{' '}
          <Link className="link" to="/settings/advanced#folders">Folders, limits and shutting down</Link>.
        </p>
        {mine.length === 0 && <p className="mt-3">Veyra Labs has no VMs.</p>}
        {rows(mine, 'Virtual machines')}
        {others.length > 0 && (
          <details className="mt-3 border-t border-line pt-3">
            <summary className="cursor-pointer text-sm">
              {count(others.length, 'other VM')} in your VM folder, {size(sum(others, (i) => i.bytes))}. Not counted above.
            </summary>
            {rows(others, 'Other virtual machines')}
          </details>
        )}
      </Section>

      <Section title="Downloads and backups">
        {kept.length === 0 && <p>Veyra Labs keeps no downloads or backups.</p>}
        {rows(kept, 'Downloads and backups')}
        {images.length > 0 && (
          <details className="mt-3 border-t border-line pt-3">
            <summary className="cursor-pointer text-sm">
              {count(images.length, 'other image')} in your folders, {size(sum(images, (i) => i.bytes))}. Not counted above.
            </summary>
            {rows(images, 'Other images')}
          </details>
        )}
      </Section>

      <Section id="data" title="Your data">
        {rows(of('data'), 'App folders')}
        {browser > 0 && <p className="mt-2 text-sm text-muted">Your browser also keeps about {size(browser)} for the 3D places and settings.</p>}
        <div className="my-5"><ProgressTransfer /></div>
        <ClearData />
      </Section>
    </SettingsFrame>
  )
}
