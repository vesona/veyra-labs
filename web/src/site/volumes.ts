/**
 * A second disk in a server, from the state it arrives in to a volume with files on it: offline, online, initialized,
 * partitioned, formatted. The volume's folders are in the device's `disk` under its letter.
 */
import { setDevice, type Site } from './model'

export type DataDisk = {
  online: boolean
  style?: 'GPT' | 'MBR'
  volume?: { letter: string; label: string; formatted: boolean }
}
export const SYSTEM_GB = 60, DATA_GB = 100
/** As it comes out of the box. */
export const unused: DataDisk = { online: false }

export const dataDisk = (site: Site) => site.devices.server.dataDisk ?? unused
/** The second volume, once it can hold files. */
export const dataVolume = (site: Site) => { const d = dataDisk(site); return d.online && d.volume?.formatted ? d.volume : undefined }
export const rootFor = (letter: string) => `${letter.toUpperCase()}:\\`

export type Stepped = { site: Site } | { error: string }
const set = (site: Site, to: DataDisk, files = site.devices.server.disk): Stepped => ({ site: setDevice(site, 'server', { dataDisk: to, disk: files }) })
/** The server's files without anything on a lettered volume. */
const without = (site: Site, letter: string) => Object.fromEntries(Object.entries(site.devices.server.disk ?? {}).filter(([p]) => !p.startsWith(rootFor(letter))))

export function setOnline(site: Site, online: boolean): Stepped {
  return set(site, { ...dataDisk(site), online })
}

export function initialize(site: Site, style: 'GPT' | 'MBR'): Stepped {
  const d = dataDisk(site)
  if (!d.online) return { error: 'The disk is offline.' }
  if (d.style) return { error: 'The disk has already been initialized.' }
  return set(site, { ...d, style })
}

export function partition(site: Site, letter: string): Stepped {
  const d = dataDisk(site), l = letter.toUpperCase()
  if (!d.online) return { error: 'The disk is offline.' }
  if (!d.style) return { error: 'The disk has not been initialized.' }
  if (d.volume) return { error: 'Not enough available capacity: the disk already has a partition.' }
  if (!/^[D-Z]$/.test(l)) return { error: 'Choose a free drive letter from D to Z.' }
  return set(site, { ...d, volume: { letter: l, label: '', formatted: false } })
}

/** Formatting empties the volume. */
export function format(site: Site, label: string): Stepped {
  const d = dataDisk(site)
  if (!d.online || !d.volume) return { error: 'There is no volume to format.' }
  const { letter } = d.volume
  return set(site, { ...d, volume: { letter, label, formatted: true } }, { ...without(site, letter), [rootFor(letter)]: { dir: true } })
}

export function removePartition(site: Site): Stepped {
  const d = dataDisk(site)
  if (!d.volume) return { error: 'There is no partition to remove.' }
  return set(site, { ...d, volume: undefined }, without(site, d.volume.letter))
}
