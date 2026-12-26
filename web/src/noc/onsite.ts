/** What the person on site can do for the desk, with their own eyes and hands: look at the cabinet and move leads. */
import { cable, inPort, portUp, type Site } from '../site/model'
import type { Company, SiteId } from './company'

/** A device's name in the middle of a sentence. */
const spoken = (name: string) => name[0].toLowerCase() + name.slice(1)

export function lookAtSwitch(site: Site): string {
  const ports = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1, device = inPort(site, n), spare = site.spare?.includes(n)
    if (!device && !spare) return
    return `Port ${n}: ${device ? `${device.name} lead` : 'a spare lead'}, light ${portUp(site, n) ? 'on' : 'off'}.`
  }).filter(Boolean)
  const loose = Object.values(site.devices).filter((d) => site.cables[d.id] === 0).map((d) => spoken(d.name))
  const spare = site.spare?.length === 2 ? `The spare lead runs from port ${site.spare[0]} to port ${site.spare[1]}.` : ''
  return ['Here is what I can see.', ...ports, spare, loose.length ? `Hanging loose: the lead for the ${loose.join(' and the ')}.` : ''].filter(Boolean).join('\n')
}

export function plugIn(site: Site, device: string, port: number): { site: Site; said: string } {
  const name = spoken(site.devices[device].name)
  if (site.cables[device] === port) return { site, said: `The ${name} lead is already in port ${port}.` }
  if (inPort(site, port) || site.spare?.includes(port)) return { site, said: `Port ${port} already has a lead in it.` }
  return { site: cable(site, device, port), said: `Done. The ${name} lead is in port ${port}.` }
}

export function pullSpare(site: Site): { site: Site; said: string } {
  return site.spare?.length ? { site: { ...site, spare: undefined }, said: 'I have taken the spare lead out.' } : { site, said: 'There is no spare lead plugged in.' }
}

export function newLead(company: Company, id: SiteId, device: string): { company: Company; said: string } {
  const name = spoken(company.sites[id].devices[device].name)
  return { company: { ...company, damaged: company.damaged.filter((d) => d !== `${id}/${device}`) }, said: `Done. The ${name} has a new lead, in the same place as the old one.` }
}

export function askVisitors(company: Company, id: SiteId): { company: Company; said: string } {
  const busy = company.downloading.includes(id)
  return { company: { ...company, downloading: company.downloading.filter((s) => s !== id) },
    said: busy ? 'One visitor had a very large download running on the guest Wi-Fi. I asked them to stop it, and they have.' : 'I had a look. Nobody on the guest Wi-Fi is doing anything unusual.' }
}
