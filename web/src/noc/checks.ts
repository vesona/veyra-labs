/**
 * The board: what people need, and whether they have it. Each check is worded as the people would say it, and is read
 * from the state of the sites. A red one never says which part is at fault: several parts can stop the same thing.
 */
import { addressFault, linked, reaches, storm, vlanOf, type Site } from '../site/model'
import { passes } from '../site/hostFirewall'
import { STOCK_PORT, type Company, type SiteId } from './company'

export type Team = 'Head office' | 'Warehouse office' | 'Loading bay' | 'Packing' | 'Security'
export const TEAMS: Team[] = ['Head office', 'Warehouse office', 'Loading bay', 'Packing', 'Security']

export type Check = {
  id: string; site: SiteId; team: Team; people: number
  title: string
  /** What the desk is told while it fails. */
  down: string
  ok: (company: Company) => boolean
}

/** On its network, with an address that works there, and not drowned by a loop. */
function online(site: Site, id: string) {
  const vlan = vlanOf(site, id)
  const flood = storm(site)
  return linked(site, id) && !site.devices[id].isolated && typeof vlan === 'number' && !addressFault(site, id) && flood !== 'trunk' && flood !== vlan
}

/** Whether one device gets an answer from another on its own site. */
const answers = (site: Site, from: string, to: string) => online(site, from) && online(site, to) && reaches(site, from, to)

/** A service on the site's server, asked for from a device that can already get there. */
const served = (site: Site, service: string, port: number) =>
  site.devices.server.services?.[service]?.state === 'running' && passes(site.devices.server.hostFirewall, 'Inbound', 'TCP', port)

/** The router takes the site's traffic to the provider. */
const uplink = (company: Company, id: SiteId) => company.lines[id] && vlanOf(company.sites[id], 'router') === 'trunk'
const internet = (company: Company, id: SiteId, from: string) => online(company.sites[id], from) && uplink(company, id)

const at = (site: SiteId, ok: (s: Site) => boolean) => (company: Company) => ok(company.sites[site])

export const CHECKS: Check[] = [
  { id: 'wh-booking', site: 'warehouse', team: 'Warehouse office', people: 2, title: 'Booking goods in', down: 'The office cannot open the stock system.',
    ok: at('warehouse', (s) => answers(s, 'office', 'server') && served(s, 'KestrelStock', STOCK_PORT)) },
  { id: 'wh-scanning', site: 'warehouse', team: 'Loading bay', people: 4, title: 'Scanning at the bay', down: 'The hand scanners cannot sync.',
    ok: at('warehouse', (s) => answers(s, 'scanners', 'server') && served(s, 'KestrelStock', STOCK_PORT)) },
  { id: 'wh-labels', site: 'warehouse', team: 'Packing', people: 4, title: 'Printing labels', down: 'Parcel labels are not printing.',
    ok: at('warehouse', (s) => answers(s, 'server', 'printer') && s.devices.server.services?.KestrelStock?.state === 'running') },
  { id: 'wh-cameras', site: 'warehouse', team: 'Security', people: 1, title: 'Watching the bay cameras', down: 'The bay camera picture cannot be opened.',
    ok: (c) => vlanOf(c.sites.warehouse, 'camera') === 30 && internet(c, 'warehouse', 'camera') },
  { id: 'wh-web', site: 'warehouse', team: 'Warehouse office', people: 2, title: 'Websites and email', down: 'Websites and email do not load in the warehouse office.',
    ok: (c) => internet(c, 'warehouse', 'office') },
  { id: 'ho-files', site: 'office', team: 'Head office', people: 7, title: 'Shared files', down: 'People cannot open the shared files.',
    ok: at('office', (s) => (['reception', 'finance'] as const).every((pc) => answers(s, pc, 'server')) && served(s, 'LanmanServer', 445)) },
  { id: 'ho-print', site: 'office', team: 'Head office', people: 7, title: 'Printing', down: 'Nothing comes out of the office printer.',
    ok: at('office', (s) => (['reception', 'finance'] as const).every((pc) => answers(s, pc, 'printer'))) },
  { id: 'ho-web', site: 'office', team: 'Head office', people: 7, title: 'Websites and email', down: 'Websites and email do not load at the head office.',
    ok: (c) => (['reception', 'finance'] as const).every((pc) => internet(c, 'office', pc)) },
  { id: 'ho-stock', site: 'office', team: 'Head office', people: 2, title: 'Stock system from the head office', down: 'Accounts cannot open the warehouse’s stock system.',
    ok: (c) => internet(c, 'office', 'finance') && uplink(c, 'warehouse') && online(c.sites.warehouse, 'server') && served(c.sites.warehouse, 'KestrelStock', STOCK_PORT) },
]

export const failing = (company: Company) => CHECKS.filter((c) => !c.ok(company))
