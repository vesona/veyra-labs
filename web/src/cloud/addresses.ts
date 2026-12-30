/** IPv4 addresses and networks as numbers. */

/** 10.20.1.7 as a number, or undefined when it is not an address. */
export function number(ip: string): number | undefined {
  const parts = ip.split('.')
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return
  return parts.reduce((sum, p) => sum * 256 + Number(p), 0)
}
export const address = (n: number) => [24, 16, 8, 0].map((shift) => Math.floor(n / 2 ** shift) % 256).join('.')

export type Network = { first: number; last: number; bits: number }

/** 10.20.0.0/16 as its first and last address. `exact` is false when the address has bits set past the prefix. */
export function network(cidr: string): (Network & { exact: boolean }) | undefined {
  const [ip, length, more] = cidr.split('/')
  const at = number(ip)
  if (at === undefined || more !== undefined || !/^\d{1,2}$/.test(length ?? '') || Number(length) > 32) return
  const bits = Number(length), size = 2 ** (32 - bits), first = Math.floor(at / size) * size
  return { first, last: first + size - 1, bits, exact: first === at }
}

export const holds = (cidr: string, ip: string) => {
  const net = network(cidr), at = number(ip)
  return !!net && at !== undefined && at >= net.first && at <= net.last
}
export const inside = (outer: string, inner: string) => {
  const a = network(outer), b = network(inner)
  return !!a && !!b && b.first >= a.first && b.last <= a.last
}
export const overlap = (one: string, other: string) => {
  const a = network(one), b = network(other)
  return !!a && !!b && a.first <= b.last && b.first <= a.last
}
