/** Address sums: addresses as 32-bit numbers, masks as lengths, and wildcard masks. */

/** An address as a number, or nothing when it is not one. */
export function numberOf(ip = ''): number | undefined {
  const parts = ip.split('.')
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) < 256)) return
  return parts.reduce((n, p) => n * 256 + Number(p), 0)
}
export const textOf = (n: number) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.')
export const maskOf = (length: number) => (length === 0 ? 0 : (0xffffffff << (32 - length)) >>> 0)

/** The length of a mask such as 255.255.255.0, or nothing when its ones are not all at the front. */
export function lengthOf(mask: number): number | undefined {
  const length = [...mask.toString(2)].filter((bit) => bit === '1').length
  return maskOf(length) === mask ? length : undefined
}
export const baseOf = (ip: number, length: number) => (ip & maskOf(length)) >>> 0
export const within = (ip: number, base: number, length: number) => baseOf(ip, length) === base

/** A network written as 10.1.2.0/24. */
export const prefixText = (base: number, length: number) => `${textOf(base)}/${length}`

/** An address and its wildcard mask. A 1 in the mask means that bit is not looked at. */
export type Range = { net: number; wild: number }
export const ANY: Range = { net: 0, wild: 0xffffffff }
export const fits = (range: Range, ip: number) => ((ip ^ range.net) & ~range.wild) === 0
/** As a router does, the bits that will not be looked at are cleared. */
export const rangeOf = (net: number, wild: number): Range => ({ net: (net & ~wild) >>> 0, wild })

/** For writing a job's start: "10.1.2.0/24" as its parts. */
export function net(text: string) {
  const [ip, length = '32'] = text.split('/')
  return { ip: numberOf(ip)!, length: Number(length) }
}
