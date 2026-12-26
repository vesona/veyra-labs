/** The desk's own paperwork for a site: what is meant to be where. It says nothing about how things are now. */
import { addressOf } from '../site/model'
import { company, PORT_PLAN, type SiteId } from './company'

const plan = company()

export default function SiteNotes({ id }: { id: SiteId }) {
  const site = plan.sites[id]
  return (
    <table className="w-full text-left text-sm">
      <thead><tr className="border-b border-line text-muted"><th className="py-1 font-semibold">Device</th><th className="font-semibold">Port</th><th className="font-semibold">VLAN</th><th className="font-semibold">Address</th></tr></thead>
      <tbody>
        {Object.entries(PORT_PLAN[id]).map(([n]) => {
          const device = Object.values(site.devices).find((d) => site.cables[d.id] === Number(n))!
          const port = site.switch!.running.ports[Number(n) - 1]
          return <tr key={n} className="border-b border-line"><td className="py-1">{device.name}</td><td>{n}</td><td>{port.mode === 'trunk' ? 'trunk' : `${port.vlan} ${site.switch!.running.vlans[port.vlan]}`}</td><td className="font-mono">{device.kind === 'router' ? '' : addressOf(site, device.id)}</td></tr>
        })}
      </tbody>
    </table>
  )
}
