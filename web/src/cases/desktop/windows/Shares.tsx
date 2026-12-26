/** Shared folders: what this server offers the network, where it is on the disk, and who each list lets in. */
import { Share } from '../../../pages/CaseMachine'
import type { Site } from '../../../site/model'
import { useDesk } from '../../../screens/os/kit'

export default function Shares({ site, change, browse }: { site: Site; change: (next: Site) => void; /** Shows a folder in Files. */ browse: (path: string) => void }) {
  const { open } = useDesk()
  return (
    <>
      <table aria-label="Shared folders" className="pc-table w-full text-left">
        <thead><tr>{['Share', 'Folder', ''].map((h) => <th key={h} scope="col" className="pr-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody>
          {Object.values(site.shares).map((s) => (
            <tr key={s.name}>
              <td className="pr-3">\\server\{s.name}</td><td className="pr-3">{s.path}</td>
              <td><button type="button" className="os-btn" onClick={() => { browse(s.path ?? 'C:\\'); open('files') }}>Open folder</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <Share site={site} change={change} />
      <p className="text-sm">Over the network both lists apply, and the stricter one wins.</p>
    </>
  )
}
