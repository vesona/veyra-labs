/** What the person on site can do for the desk, with their own eyes and hands: look at the cabinet and move leads. */
import { cable, inPort, portUp, type Site } from '../site/model'

export function lookAtSwitch(site: Site): string {
  const ports = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1, device = inPort(site, n), spare = site.spare?.includes(n)
    if (!device && !spare) return
    return `Port ${n}: ${device ? `${device.name} lead` : 'a spare lead'}, light ${portUp(site, n) ? 'on' : 'off'}.`
  }).filter(Boolean)
  const loose = Object.values(site.devices).filter((d) => site.cables[d.id] === 0).map((d) => d.name)
  const spare = site.spare?.length === 2 ? `The spare lead runs from port ${site.spare[0]} to port ${site.spare[1]}.` : ''
  return ['Here is what I can see.', ...ports, spare, loose.length ? `Hanging loose: the lead for the ${loose.join(' and the ')}.` : ''].filter(Boolean).join('\n')
}

export function plugIn(site: Site, device: string, port: number): { site: Site; said: string } {
  const name = site.devices[device].name
  if (site.cables[device] === port) return { site, said: `The ${name} lead is already in port ${port}.` }
  if (inPort(site, port) || site.spare?.includes(port)) return { site, said: `Port ${port} already has a lead in it.` }
  return { site: cable(site, device, port), said: `Done. The ${name} lead is in port ${port}.` }
}

export function pullSpare(site: Site): { site: Site; said: string } {
  return site.spare?.length ? { site: { ...site, spare: undefined }, said: 'I have taken the spare lead out.' } : { site, said: 'There is no spare lead plugged in.' }
}
