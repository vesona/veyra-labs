/** Disk Management: the server's disks, and taking the second one from the box to a volume that holds files. */
import { useState } from 'react'
import { Dialog, useDesk } from '../../../screens/os/kit'
import type { Site } from '../../../site/model'
import { DATA_GB, SYSTEM_GB, dataDisk, format, initialize, partition, removePartition, rootFor, setOnline, type Stepped } from '../../../site/volumes'

export default function DiskManagement({ site, change, browse }: { site: Site; change: (next: Site) => void; /** Shows a folder in Files. */ browse: (path: string) => void }) {
  const [asking, setAsking] = useState<'volume' | 'format' | 'delete'>()
  const disk = dataDisk(site), v = disk.volume
  const { open } = useDesk()
  const apply = (s: Stepped) => { if ('site' in s) change(s.site) }
  const button = (text: string, run: () => void) => <button type="button" className="os-btn" onClick={run}>{text}</button>
  return (
    <>
      <table aria-label="Disks" className="w-full text-left">
        <thead><tr>{['Disk', 'Size', 'State', 'Volume'].map((h) => <th key={h} scope="col" className="pr-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody>
          <tr><td className="pr-3">Disk 0</td><td className="pr-3">{SYSTEM_GB} GB</td><td className="pr-3">Online, GPT</td><td>C: System (NTFS)</td></tr>
          <tr>
            <td className="pr-3">Disk 1</td><td className="pr-3">{DATA_GB} GB</td>
            <td className="pr-3">{disk.online ? `Online, ${disk.style ?? 'not initialized'}` : 'Offline'}</td>
            <td>{!disk.online ? '' : !v ? 'Unallocated' : `${v.letter}: ${v.label} (${v.formatted ? 'NTFS' : 'not formatted'})`}</td>
          </tr>
        </tbody>
      </table>
      <div className="os-actions" role="group" aria-label="Disk 1">
        {!disk.online ? button('Bring Disk 1 online', () => apply(setOnline(site, true)))
          : !disk.style ? <>{button('Initialize as GPT', () => apply(initialize(site, 'GPT')))}{button('Initialize as MBR', () => apply(initialize(site, 'MBR')))}</>
            : !v ? button('New simple volume…', () => setAsking('volume'))
              : <>{v.formatted && button('Open', () => { browse(rootFor(v.letter)); open('files') })}{button('Format…', () => setAsking('format'))}{button('Delete volume…', () => setAsking('delete'))}</>}
        {disk.online && button('Take offline', () => apply(setOnline(site, false)))}
      </div>
      {asking === 'volume' && <NewVolume close={() => setAsking(undefined)} make={(letter, label) => {
        const made = partition(site, letter)
        if ('site' in made) apply(format(made.site, label))
      }} />}
      {(asking === 'format' || asking === 'delete') && v && (
        <Dialog title={asking === 'format' ? `Format ${v.letter}:?` : `Delete volume ${v.letter}:?`} cancel={() => setAsking(undefined)}>
          <p>Everything on the volume is erased.</p>
          <footer>
            <button type="button" onClick={() => setAsking(undefined)}>Cancel</button>
            <button type="submit" className="os-primary" onClick={() => { setAsking(undefined); apply(asking === 'format' ? format(site, v.label) : removePartition(site)) }}>{asking === 'format' ? 'Format' : 'Delete'}</button>
          </footer>
        </Dialog>
      )}
    </>
  )
}

function NewVolume({ close, make }: { close: () => void; make: (letter: string, label: string) => void }) {
  const [letter, setLetter] = useState('D')
  const [label, setLabel] = useState('Data')
  return (
    <Dialog title="New simple volume" cancel={close}>
      <label className="flex items-center justify-between gap-2">Drive letter <select value={letter} onChange={(e) => setLetter(e.target.value)}>{[...'DEFGH'].map((l) => <option key={l}>{l}</option>)}</select></label>
      <label className="flex items-center justify-between gap-2">Label <input value={label} maxLength={32} autoComplete="off" onChange={(e) => setLabel(e.target.value.replace(/["\\/:*?<>|]/g, ''))} /></label>
      <p>The whole disk, formatted with NTFS.</p>
      <footer>
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" className="os-primary" onClick={() => { make(letter, label); close() }}>Create</button>
      </footer>
    </Dialog>
  )
}
