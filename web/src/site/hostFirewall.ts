/**
 * The firewall a computer runs on itself, as Windows Defender Firewall behaves: what comes in is turned away unless a
 * rule lets it in, what goes out leaves unless a rule stops it, and a rule that blocks beats one that allows.
 */
export type Direction = 'Inbound' | 'Outbound'
export type Protocol = 'TCP' | 'UDP' | 'ICMPv4' | 'Any'
export type Profile = 'Domain' | 'Private' | 'Public'
export type HostRule = {
  name: string; direction: Direction; action: 'Allow' | 'Block'; protocol: Protocol
  /** The local port for what comes in, the remote port for what goes out. Left out, every port. */
  port?: number
  enabled: boolean
}
export type HostFirewall = { off: Profile[]; rules: HostRule[] }

export const PROFILES: Profile[] = ['Domain', 'Private', 'Public']
/** The kind of network the computer is on, so the profile that counts. */
export const IN_USE: Profile = 'Private'

/** A computer nobody has touched has this. Sharing files and printers put its rule there. */
export const standard: HostFirewall = { off: [], rules: [{ name: 'File and Printer Sharing (SMB-In)', direction: 'Inbound', action: 'Allow', protocol: 'TCP', port: 445, enabled: true }] }

export function passes(firewall: HostFirewall | undefined, direction: Direction, protocol: Protocol, port?: number): boolean {
  const { off, rules } = firewall ?? standard
  if (off.includes(IN_USE)) return true
  const fits = rules.filter((r) => r.enabled && r.direction === direction && (r.protocol === 'Any' || r.protocol === protocol) && (r.port === undefined || r.port === port))
  if (fits.some((r) => r.action === 'Block')) return false
  return direction === 'Outbound' || fits.length > 0
}
