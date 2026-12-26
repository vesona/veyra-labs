/**
 * The board: what people need, and whether they have it. Each check is worded as the people would say it, and is read
 * from the state of the sites. A red one never says which part is at fault: several parts can stop the same thing.
 */
import { reaches, vlanOf, type Site } from '../site/model'
import { passes } from '../site/hostFirewall'
import { STOCK_PORT, type Company, type SiteId } from './company'
import { damaged, online, strained, uplinked } from './network'

export type Team = 'Head office' | 'Warehouse office' | 'Loading bay' | 'Packing' | 'Security'
export const TEAMS: Team[] = ['Head office', 'Warehouse office', 'Loading bay', 'Packing', 'Security']

export type Check = {
  id: string; site: SiteId; team: Team; people: number
  title: string
  /** What the desk is told while it fails, and while it crawls. */
  down: string
  slow: string
  ok: (company: Company) => boolean
  /** What it travels through: the devices whose leads it uses, and the sites whose provider line it crosses. */
  through: `${SiteId}/${string}`[]
  lines: SiteId[]
}

/** Whether one device gets an answer from another on its own site. */
const answers = (site: Site, from: string, to: string) => online(site, from) && online(site, to) && reaches(site, from, to)

/** A service on the site's server, asked for from a device that can already get there. */
const served = (site: Site, service: string, port: number) =>
  site.devices.server.services?.[service]?.state === 'running' && passes(site.devices.server.hostFirewall, 'Inbound', 'TCP', port)

const internet = (company: Company, id: SiteId, from: string) => online(company.sites[id], from) && uplinked(company, id)

const at = (site: SiteId, ok: (s: Site) => boolean) => (company: Company) => ok(company.sites[site])

export const CHECKS: Check[] = [
  { id: 'wh-booking', site: 'warehouse', team: 'Warehouse office', people: 2, title: 'Booking goods in', down: 'The office cannot open the stock system.',
    slow: 'The stock system takes ages to open in the office.', through: ['warehouse/office', 'warehouse/server'], lines: [],
    ok: at('warehouse', (s) => answers(s, 'office', 'server') && served(s, 'KestrelStock', STOCK_PORT)) },
  { id: 'wh-scanning', site: 'warehouse', team: 'Loading bay', people: 4, title: 'Scanning at the bay', down: 'The hand scanners cannot sync.',
    slow: 'The hand scanners take ages to sync.', through: ['warehouse/scanners', 'warehouse/server'], lines: [],
    ok: at('warehouse', (s) => answers(s, 'scanners', 'server') && served(s, 'KestrelStock', STOCK_PORT)) },
  { id: 'wh-labels', site: 'warehouse', team: 'Packing', people: 4, title: 'Printing labels', down: 'Parcel labels are not printing.',
    slow: 'Parcel labels come out minutes late.', through: ['warehouse/server', 'warehouse/printer'], lines: [],
    ok: at('warehouse', (s) => answers(s, 'server', 'printer') && s.devices.server.services?.KestrelStock?.state === 'running') },
  { id: 'wh-cameras', site: 'warehouse', team: 'Security', people: 1, title: 'Watching the bay cameras', down: 'The bay camera picture cannot be opened.',
    slow: 'The bay camera picture keeps freezing.', through: ['warehouse/camera'], lines: ['warehouse'],
    ok: (c) => vlanOf(c.sites.warehouse, 'camera') === 30 && internet(c, 'warehouse', 'camera') },
  { id: 'wh-web', site: 'warehouse', team: 'Warehouse office', people: 2, title: 'Websites and email', down: 'Websites and email do not load in the warehouse office.',
    slow: 'Websites and email crawl in the warehouse office.', through: ['warehouse/office'], lines: ['warehouse'],
    ok: (c) => internet(c, 'warehouse', 'office') },
  { id: 'ho-files', site: 'office', team: 'Head office', people: 7, title: 'Shared files', down: 'People cannot open the shared files.',
    slow: 'Shared files take ages to open and save.', through: ['office/reception', 'office/finance', 'office/server'], lines: [],
    ok: at('office', (s) => (['reception', 'finance'] as const).every((pc) => answers(s, pc, 'server')) && served(s, 'LanmanServer', 445)) },
  { id: 'ho-print', site: 'office', team: 'Head office', people: 7, title: 'Printing', down: 'Nothing comes out of the office printer.',
    slow: 'Pages take minutes to start printing.', through: ['office/reception', 'office/finance', 'office/printer'], lines: [],
    ok: at('office', (s) => (['reception', 'finance'] as const).every((pc) => answers(s, pc, 'printer'))) },
  { id: 'ho-web', site: 'office', team: 'Head office', people: 7, title: 'Websites and email', down: 'Websites and email do not load at the head office.',
    slow: 'Websites and email crawl at the head office.', through: ['office/reception', 'office/finance'], lines: ['office'],
    ok: (c) => (['reception', 'finance'] as const).every((pc) => internet(c, 'office', pc)) },
  { id: 'ho-stock', site: 'office', team: 'Head office', people: 2, title: 'Stock system from the head office', down: 'Accounts cannot open the warehouse’s stock system.',
    slow: 'The warehouse’s stock system crawls for accounts.', through: ['office/finance', 'warehouse/server'], lines: ['office', 'warehouse'],
    ok: (c) => internet(c, 'office', 'finance') && uplinked(c, 'warehouse') && online(c.sites.warehouse, 'server') && served(c.sites.warehouse, 'KestrelStock', STOCK_PORT) },
]

export type How = 'down' | 'slow'

/** Undefined when all is well. */
export function state(check: Check, company: Company): How | undefined {
  if (!check.ok(company)) return 'down'
  const lossy = check.through.some((t) => { const [site, device] = t.split('/') as [SiteId, string]; return damaged(company, site, device) })
  return lossy || check.lines.some((id) => strained(company, id)) ? 'slow' : undefined
}

export const failing = (company: Company) => CHECKS.filter((c) => state(c, company))
