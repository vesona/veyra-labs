/**
 * Kestrel Freight as the network desk sees it: two sites on the shared site model (../site), each with its own provider
 * line. The warehouse is the one the warehouse jobs use, with the services its server runs added.
 */
import { byId, emptySite, type Account, type Config, type Device, type Site } from '../site/model'
import { standard, type HostFirewall } from '../site/hostFirewall'
import { port, warehouse } from '../site/warehouse'
import { wan, type Wan } from './network'

export type SiteId = 'office' | 'warehouse'
export const SITES: Record<SiteId, { name: string; contact: string; switch: string }> = {
  office: { name: 'Head office', contact: 'Theo', switch: 'sw-office' },
  warehouse: { name: 'Warehouse', contact: 'Dana', switch: 'sw-bay' },
}
export const siteIds = Object.keys(SITES) as SiteId[]

/**
 * `wan` is each site's two provider lines and which one it uses; the lines are the provider's to mend, not ours.
 * `damaged` names leads that lose what they carry, and `downloading` the sites where a visitor is filling the line.
 */
export type Company = { sites: Record<SiteId, Site>; wan: Record<SiteId, Wan>; damaged: string[]; downloading: SiteId[] }

/** A shift starts at 09:00. */
export const START = Date.UTC(2026, 2, 10, 9, 0)

export const STOCK_PORT = 443
const running = { state: 'running', start: 'auto' } as const
/** Copies the server's files away at night, so it is stopped in the day. */
const copy = { state: 'stopped', start: 'manual' } as const
const stockFirewall: HostFirewall = { off: [], rules: [...standard.rules, { name: 'Kestrel Stock (HTTPS-In)', direction: 'Inbound', action: 'Allow', protocol: 'TCP', port: STOCK_PORT, enabled: true }] }

const account = (name: string, groups: string[]): Account => ({ name, enabled: true, passwordReset: false, groups })
const share = (who: string) => ({ Projects: { name: 'Projects', host: 'server', access: { Administrators: 'full' as const, [who]: 'change' as const }, folder: { Administrators: 'full' as const, [who]: 'change' as const } } })

/** The names printed on the switch ports, so that the console says what should be where. */
export const PORT_PLAN: Record<SiteId, Record<number, string>> = {
  warehouse: { 1: 'STOCK-SRV', 2: 'OFFICE-PC', 3: 'SCANNERS', 4: 'LABELS', 7: 'GUEST-WIFI', 9: 'BAY-CAM', 11: 'ROUTER' },
  office: { 1: 'FILE-SRV', 2: 'RECEPTION', 3: 'ACCOUNTS', 4: 'PRINTER', 7: 'GUEST-WIFI', 11: 'ROUTER' },
}

const named = (site: SiteId, config: Config): Config => ({ ...config, ports: config.ports.map((p, i) => PORT_PLAN[site][i + 1] ? { ...p, name: PORT_PLAN[site][i + 1] } : p) })

function warehouseSite(): Site {
  const site = warehouse()
  const config = named('warehouse', site.switch!.running)
  const server: Device = { ...site.devices.server, services: { KestrelStock: running, LanmanServer: running, KestrelBackup: copy }, hostFirewall: stockFirewall }
  return {
    ...site,
    clock: START,
    devices: { ...site.devices, server },
    switch: { ...site.switch!, running: config, startup: structuredClone(config) },
    accounts: { dana: account('dana', ['Users']) },
    shares: share('Users'),
  }
}

function officeSite(): Site {
  const fixed = (id: string, name: string, kind: Device['kind'], n: number): Device =>
    ({ id, name, kind, panel: n, mac: `001a.4c00.00${10 + n}`, address: { dhcp: true, reserve: n === 1 ? 10 : n * 10 + 1 } })
  const config = named('office', {
    vlans: { 1: 'default', 10: 'STAFF', 20: 'GUEST' },
    ports: [port(10), port(10), port(10), port(10), port(1, false), port(1, false), port(20), port(1, false), port(1, false), port(1, false), port(1, true, 'trunk'), port(1, false)],
  })
  const subnet = (base: string) => ({ base, gateway: 1, static: [2, 99] as [number, number], dhcp: [100, 199] as [number, number] })
  return {
    ...emptySite(),
    clock: START,
    devices: byId([
      { ...fixed('server', 'File server', 'server', 1), services: { LanmanServer: running, KestrelBackup: copy } },
      fixed('reception', 'Reception PC', 'pc', 2),
      fixed('finance', 'Accounts PC', 'pc', 3),
      fixed('printer', 'Office printer', 'printer', 4),
      fixed('guest', 'Guest Wi-Fi', 'ap', 7),
      fixed('router', 'Internet router', 'router', 11),
    ]),
    switch: { name: SITES.office.switch, running: config, startup: structuredClone(config), learnt: {}, tripped: [] },
    cables: { server: 1, reception: 2, finance: 3, printer: 4, guest: 7, router: 11 },
    subnets: { 10: subnet('192.168.50'), 20: subnet('192.168.60') },
    dns: { 'files.kestrel.lan': '192.168.50.10', 'stock.kestrel.lan': '192.168.10.11' },
    accounts: { theo: account('theo', ['Users']) },
    shares: share('Users'),
  }
}

export const company = (): Company => ({ sites: { office: officeSite(), warehouse: warehouseSite() }, wan: { office: wan(), warehouse: wan() }, damaged: [], downloading: [] })
