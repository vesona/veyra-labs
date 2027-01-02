import { post, when } from '../lib/api'
import ConfirmButton from './ConfirmButton'

export type VmDisk = {
  id: string; bytes: number; snapshotBytes: number
  snapshots: { name: string; kind: 'baseline' | 'save' | 'yours'; made: string | null; leftover: boolean }[]
}

export const size = (bytes: number) => bytes >= 2 ** 30 ? `${(bytes / 2 ** 30).toFixed(1)} GB` : `${Math.round(bytes / 2 ** 20)} MB`

/** What taking a snapshot costs, said before one is taken. */
export const snapshotSpace = (disk?: VmDisk) =>
  `A snapshot takes little at first and grows as you change the VM, at most by as much as the VM's disk can hold.${disk ? ` The VM takes ${size(disk.bytes)} now.` : ''}`

const kinds = { baseline: 'Baseline: Restore goes back to it.', save: 'A problem you saved.', yours: 'Yours, made in VMware.' }

/** A VM's size on this computer and its snapshots. */
export default function VmSnapshots({ id, name, disk, onChanged }: { id: string; name: string; disk?: VmDisk; onChanged: () => void }) {
  if (!disk) return <p className="text-sm text-muted">Measuring.</p>
  const count = disk.snapshots.length
  return (
    <div className="text-sm text-muted">
      <p>
        <b>{size(disk.bytes)}</b> on this computer.{' '}
        {count === 0 ? 'No snapshots.' : `${count} snapshot${count === 1 ? ', which takes' : 's, which together take'} ${size(disk.snapshotBytes)} of that. VMware keeps no size for each one.`}
      </p>
      {count > 0 && (
        <ul className="mt-1 border-l border-line pl-3" aria-label={`Snapshots of ${name}`}>
          {disk.snapshots.map((s, n) => (
            <li key={n} className="flex flex-wrap items-center gap-x-2">
              <code className="break-all">{s.name}</code>
              {s.made && <span>{when(s.made)}</span>}
              <span>{s.leftover ? 'A saved problem that is over.' : kinds[s.kind]}</span>
              {s.leftover && (
                <ConfirmButton size="sm" variant="ghost" title="Remove this saved copy?" confirm="Remove it"
                  description={`This removes the snapshot ${s.name} from ${name} and frees its space. Its problem is already over. It cannot be undone.`}
                  action={async () => { await post(`/api/vms/${id}/remove-save`, { name: s.name, confirmed: true }); onChanged() }}>
                  Remove
                </ConfirmButton>
              )}
            </li>
          ))}
        </ul>
      )}
      {count > 0 && <p className="mt-1">To remove one yourself: in VMware, select the VM, then VM, Snapshot, Snapshot Manager. Without the baseline, Restore stops working.</p>}
    </div>
  )
}
