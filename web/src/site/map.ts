/**
 * A site as a monitoring tool would draw it: what is plugged into which port, and whether each link is up. It reads
 * only that. A wrong VLAN, address or setting looks like any other working link. For any site; see NetworkMap.
 */
import { linked, type Device, type Site } from './model'

export type MapDevice = { id: string; name: string; kind: Device['kind']; /** The switch port, where there is a switch. */ port?: number; up: boolean }
export type SiteMap = { switch?: string; devices: MapDevice[] }

export function siteMap(site: Site): SiteMap {
  const devices = Object.values(site.devices).map((d) => ({
    id: d.id, name: d.name, kind: d.kind,
    // A lead that has come out is still drawn where it was last seen, with its link down.
    port: d.id in site.cables ? site.cables[d.id] || d.panel : undefined,
    up: linked(site, d.id),
  }))
  return { switch: site.switch?.name, devices: devices.sort((a, b) => (a.port ?? 99) - (b.port ?? 99)) }
}

/** Only what is connected to what, for where ports and link lights are for the player to find out. */
export const wiring = (site: Site): SiteMap => ({ ...siteMap(site), devices: siteMap(site).devices.map(({ port: _, ...d }) => ({ ...d, up: true })) })
