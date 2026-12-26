/**
 * What joins the two sites to the world, and what travels over it. The cables inside a site are the site model's own;
 * this adds each site's two provider lines, the leads that are damaged and who is using a lot of the line. All of it is
 * plain data, and how full a line is follows from what is switched on.
 */
import { addressFault, inPort, linked, storm, vlanOf, type Site } from '../site/model'
import type { Company, SiteId } from './company'

export type Which = 'main' | 'backup'
export type Line = { up: boolean; /** Percent of what is sent that never arrives. */ loss: number }
export type Wan = { use: Which; main: Line; backup: Line }

export const LINES_OUT: Record<Which, { name: string; mbit: number }> = { main: { name: 'Main line', mbit: 100 }, backup: { name: 'Backup line', mbit: 30 } }
export const wan = (): Wan => ({ use: 'main', main: { up: true, loss: 0 }, backup: { up: true, loss: 0 } })

/** On its network, with an address that works there, and not drowned by a loop. */
export function online(site: Site, id: string) {
  const vlan = vlanOf(site, id)
  const flood = storm(site)
  return linked(site, id) && !site.devices[id].isolated && typeof vlan === 'number' && !addressFault(site, id) && flood !== 'trunk' && flood !== vlan
}

/** The router takes the site's traffic to the provider, on whichever line it is using. */
export const uplinked = (company: Company, id: SiteId) => company.wan[id][company.wan[id].use].up && vlanOf(company.sites[id], 'router') === 'trunk'

/** What each device usually sends out of its site, in Mbit a second. */
const USUAL: Record<SiteId, Record<string, number>> = {
  warehouse: { server: 2, office: 3, camera: 4, guest: 2 },
  office: { server: 1, reception: 3, finance: 3, guest: 2 },
}

/** What one device is sending out right now. */
export function sending(company: Company, id: SiteId, device: string): number {
  const site = company.sites[id]
  if (!uplinked(company, id) || !online(site, device)) return 0
  const copying = device === 'server' && site.devices.server.services?.KestrelBackup?.state === 'running'
  const downloading = device === 'guest' && company.downloading.includes(id)
  return (USUAL[id][device] ?? 0) + (copying ? 150 : 0) + (downloading ? 120 : 0)
}

/** What the site asks of its line, and what the line it is on can carry. */
export const asked = (company: Company, id: SiteId) => Object.keys(company.sites[id].devices).reduce((sum, d) => sum + sending(company, id, d), 0)
export const carried = (company: Company, id: SiteId) => Math.min(asked(company, id), LINES_OUT[company.wan[id].use].mbit)

/** A line that loses what is sent, or is as full as it gets, makes everything on it slow. */
export const strained = (company: Company, id: SiteId) =>
  company.wan[id][company.wan[id].use].loss > 2 || asked(company, id) >= LINES_OUT[company.wan[id].use].mbit * 0.9

/** Its lead is damaged, or the port the lead is in. */
export const damaged = (company: Company, id: SiteId, device: string) =>
  company.damaged.includes(`${id}/${device}`) || company.damaged.includes(`${id}/port${company.sites[id].cables[device]}`)

/** What the switch counts on each port that has a lead in it. */
export function counters(company: Company, id: SiteId) {
  const site = company.sites[id]
  return site.switch!.running.ports.flatMap((port, i) => {
    const device = inPort(site, i + 1)
    if (!device) return []
    const mbit = device.kind === 'router' ? carried(company, id) : sending(company, id, device.id)
    return [{ port: i + 1, name: port.name ?? device.name, mbit, errors: damaged(company, id, device.id) ? 4182 : 0 }]
  })
}
