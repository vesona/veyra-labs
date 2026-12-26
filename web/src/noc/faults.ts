/**
 * What can go wrong on a shift. Each fault changes the site model as something real would, and nothing else: the board
 * finds out for itself. `cause` is only told in the report, once the shift is over.
 */
import { cable, setDevice, setHostFirewall, setService, type Config, type Port, type Site } from '../site/model'
import { standard } from '../site/hostFirewall'
import { SITES, siteIds, type Company, type SiteId } from './company'
import type { Line } from './network'

/** `ours` can be fixed from the desk or by somebody on site. A provider's fault can only be reported. */
export type Fault = { id: string; site: SiteId; owner: 'ours' | 'provider'; cause: string; apply: (company: Company) => Company }

const on = (company: Company, id: SiteId, change: (site: Site) => Site): Company => ({ ...company, sites: { ...company.sites, [id]: change(company.sites[id]) } })

/** A change that is in the saved configuration too, so comparing the two does not point at it. */
const both = (site: Site, change: (config: Config) => Config): Site => ({ ...site, switch: { ...site.switch!, running: change(site.switch!.running), startup: change(site.switch!.startup) } })
/** The port a device's lead is in now, or was meant to be in. */
const portOf = (site: Site, device: string) => site.cables[device] || site.devices[device].panel!
const onPort = (device: string, change: Partial<Port>) => (site: Site) => {
  const at = portOf(site, device) - 1
  return both(site, (c) => ({ ...c, ports: c.ports.map((p, i) => i === at ? { ...p, ...change } : p) }))
}

function fault(id: string, site: SiteId, cause: string, change: (site: Site) => Site, owner: Fault['owner'] = 'ours'): Fault {
  return { id: `${site}-${id}`, site, owner, cause: `${SITES[site].name}: ${cause}`, apply: (c) => on(c, site, change) }
}

const shut = (site: SiteId, device: string, what: string) => fault(`shut-${device}`, site, `the switch port for the ${what} was shut down.`, onPort(device, { up: false }))
const moved = (site: SiteId, device: string, what: string, vlan: number) => fault(`vlan-${device}`, site, `the switch port for the ${what} was in the wrong VLAN.`, onPort(device, { vlan }))
const unplugged = (site: SiteId, device: string, what: string) => fault(`lead-${device}`, site, `the ${what}’s lead had come out of the switch.`, (s) => cable(s, device, 0))
const uplinkPort = (site: SiteId) => fault('uplink', site, 'the router’s switch port had stopped being a trunk. It looked like the provider.', onPort('router', { mode: 'access', vlan: 1 }))
const service = (site: SiteId, name: string, what: string) => fault(`service-${name}`, site, `${what} on the server had stopped.`, (s) => setService(s, 'server', name, { state: 'stopped' }))

/** Faults of our own, by site. A shift takes one from each. */
export const OURS: Record<SiteId, Fault[]> = {
  warehouse: [
    moved('warehouse', 'scanners', 'scanner access point', 20),
    moved('warehouse', 'server', 'stock server', 1),
    shut('warehouse', 'printer', 'label printer'),
    shut('warehouse', 'office', 'office PC'),
    unplugged('warehouse', 'scanners', 'scanner access point'),
    unplugged('warehouse', 'printer', 'label printer'),
    uplinkPort('warehouse'),
    service('warehouse', 'KestrelStock', 'the Kestrel Stock service'),
    fault('firewall', 'warehouse', 'a new rule in the stock server’s own firewall was turning the stock system away.', (s) => {
      const now = s.devices.server.hostFirewall ?? standard
      return setHostFirewall(s, 'server', { ...now, rules: [...now.rules, { name: 'Lockdown (HTTPS)', direction: 'Inbound', action: 'Block', protocol: 'TCP', port: 443, enabled: true }] })
    }),
    fault('loop', 'warehouse', 'a spare lead joined two ports and looped the switch, with spanning tree off.', (s) =>
      ({ ...both(s, (c) => ({ ...c, stp: false, ports: c.ports.map((p, i) => i === 4 || i === 5 ? { ...p, up: true, mode: 'access', vlan: 10 } : p) })), spare: [5, 6] })),
  ],
  office: [
    service('office', 'LanmanServer', 'file sharing (the Server service)'),
    shut('office', 'server', 'file server'),
    shut('office', 'printer', 'office printer'),
    moved('office', 'printer', 'office printer', 20),
    moved('office', 'finance', 'accounts PC', 20),
    unplugged('office', 'server', 'file server'),
    unplugged('office', 'printer', 'office printer'),
    uplinkPort('office'),
    fault('vlan-gone', 'office', 'the STAFF VLAN had been deleted from the switch.', (s) =>
      both(s, (c) => ({ ...c, vlans: Object.fromEntries(Object.entries(c.vlans).filter(([id]) => id !== '10')) }))),
    fault('isolated', 'office', 'the file server had been given a fixed address from the wrong network.', (s) =>
      setDevice(s, 'server', { address: { ip: '192.168.5.10', mask: '255.255.255.0', gateway: '192.168.5.1' } })),
  ],
}

/** Faults that leave things working, but slowly. */
const filled = (site: SiteId): Fault[] => [
  fault('copy', site, 'the server’s offsite copy had been started in working hours and filled the line out.', (s) => setService(s, 'server', 'KestrelBackup', { state: 'running' })),
  { id: `${site}-download`, site, owner: 'ours', cause: `${SITES[site].name}: somebody on the guest Wi-Fi was pulling down something huge and filled the line out.`,
    apply: (c) => ({ ...c, downloading: [...c.downloading, site] }) },
]
const worn = (site: SiteId, device: string, what: string): Fault => ({ id: `${site}-worn-${device}`, site, owner: 'ours',
  cause: `${SITES[site].name}: the ${what}’s lead was damaged, so much of what it carried had to be sent again.`, apply: (c) => ({ ...c, damaged: [...c.damaged, `${site}/${device}`] }) })

export const SLOW: Record<SiteId, Fault[]> = {
  warehouse: [...filled('warehouse'), worn('warehouse', 'server', 'stock server'), worn('warehouse', 'scanners', 'scanner access point'), worn('warehouse', 'printer', 'label printer')],
  office: [...filled('office'), worn('office', 'server', 'file server'), worn('office', 'printer', 'office printer'), worn('office', 'finance', 'accounts PC')],
}

const mainLine = (id: string, site: SiteId, cause: string, to: Line): Fault =>
  ({ id: `${site}-${id}`, site, owner: 'provider', cause: `${SITES[site].name}: ${cause}`, apply: (c) => ({ ...c, wan: { ...c.wan, [site]: { ...c.wan[site], main: to } } }) })

/** The provider's to mend. Until they have, the site can go over to its backup line. */
export const LINES: Fault[] = siteIds.flatMap((site) => [
  mainLine('line', site, 'the provider’s main line was down.', { up: false, loss: 0 }),
  mainLine('loss', site, 'the provider’s main line was losing much of what was sent.', { up: true, loss: 8 }),
])

export const faultById = (id: string) => [...LINES, ...siteIds.flatMap((site) => [...OURS[site], ...SLOW[site]])].find((f) => f.id === id)!
