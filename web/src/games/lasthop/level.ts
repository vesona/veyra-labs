/** Last Hop's level: the floor, the lanes, what can be built, what comes and when. Numbers to tune are all here. */
export const WIDTH = 24
export const HEIGHT = 15

export type Spot = { x: number; y: number }
export type LaneName = 'west' | 'north' | 'south'
export type Kind = 'firewall' | 'scanner' | 'limiter'
export type Foe = 'worm' | 'bot' | 'ransom' | 'rootkit' | 'sniffer' | 'zeroday'

const at = (x: number, y: number): Spot => ({ x, y })

/** The corners each lane turns at, from its entry to the server. */
export const LANES: Record<LaneName, Spot[]> = {
  west: [at(-1, 7), at(5, 7), at(5, 3), at(11, 3), at(11, 8), at(17, 8), at(17, 7), at(21, 7)],
  north: [at(14, -1), at(14, 1), at(19, 1), at(19, 5), at(15, 5), at(15, 6), at(21, 6)],
  south: [at(8, 15), at(8, 11), at(14, 11), at(14, 13), at(19, 13), at(19, 10), at(21, 10), at(21, 8)],
}

export const SERVER: Spot[] = [at(22, 6), at(22, 7), at(22, 8), at(21, 6), at(21, 7), at(21, 8)]

/** Where a tap can go. Those near the server are safe and slow. Those far out are fast, and their cable is long. */
export const SOCKETS: (Spot & { rate: number })[] = [
  { x: 23, y: 3, rate: 1.4 }, { x: 23, y: 11, rate: 1.4 },
  { x: 13, y: 6, rate: 2 }, { x: 16, y: 10, rate: 2 },
  { x: 2, y: 3, rate: 3 }, { x: 2, y: 11, rate: 3 }, { x: 9, y: 0, rate: 3 },
]

/** Old racks that nothing can be built on. Cable cannot pass them either. */
export const RACKS: Spot[] = [
  at(3, 5), at(3, 6), at(8, 6), at(8, 7), at(9, 6), at(9, 7), at(17, 3), at(23, 5), at(23, 9),
  at(20, 3), at(20, 4), at(11, 13), at(11, 14), at(4, 13), at(16, 3),
]

export const CABLE = { cost: 2, rate: 4, health: 1 }
export const FIBER = { cost: 6, rate: 11, health: 2.5 }

export type Device = {
  name: string
  does: string
  cost: number
  upgrade: number
  range: [number, number]
  /** Seconds between shots. */
  every: number
  damage: [number, number]
  /** Packets one shot takes, or packets a second for the limiter. */
  uses: number
  holds: number
  slow: [number, number]
}

export const DEVICES: Record<Kind, Device> = {
  firewall: { name: 'Firewall', does: 'Quick shots at short range.', cost: 40, upgrade: 55, range: [2.5, 2.9], every: 0.4, damage: [7, 11], uses: 0.5, holds: 6, slow: [0, 0] },
  scanner: { name: 'Scanner', does: 'Heavy shots at long range. Finds rootkits.', cost: 110, upgrade: 100, range: [4.4, 5.2], every: 1.9, damage: [55, 90], uses: 4, holds: 12, slow: [0, 0] },
  limiter: { name: 'Limiter', does: 'Slows everything near it.', cost: 50, upgrade: 50, range: [2.2, 2.8], every: 0, damage: [0, 0], uses: 0.6, holds: 4, slow: [0.45, 0.6] },
}

export const TAP = { cost: 30, upgrade: 60, faster: 1.6 }

export type Threat = { name: string; many: string; health: number; speed: number; harm: number; pays: number; size: number }

export const FOES: Record<Foe, Threat> = {
  worm: { name: 'Worm', many: 'worms', health: 30, speed: 1.1, harm: 1, pays: 2, size: 0.3 },
  bot: { name: 'Bot', many: 'bots', health: 12, speed: 1.7, harm: 1, pays: 1, size: 0.2 },
  ransom: { name: 'Ransomware', many: 'ransomware', health: 260, speed: 0.65, harm: 6, pays: 14, size: 0.44 },
  rootkit: { name: 'Rootkit', many: 'rootkits', health: 70, speed: 1.2, harm: 3, pays: 7, size: 0.3 },
  sniffer: { name: 'Sniffer', many: 'sniffers', health: 100, speed: 0.9, harm: 2, pays: 8, size: 0.34 },
  zeroday: { name: 'Zero-day', many: 'zero-day', health: 2200, speed: 0.5, harm: 20, pays: 100, size: 0.7 },
}

/** `lane` is a place in this run's order of lanes: 0 is always west, 1 and 2 are north and south in a random order. */
export type Group = { foe: Foe; count: number; lane: 0 | 1 | 2; gap: number; after?: number }

export const WAVES: Group[][] = [
  [{ foe: 'worm', count: 5, lane: 0, gap: 1.8 }],
  [{ foe: 'worm', count: 12, lane: 0, gap: 1.2 }],
  [{ foe: 'bot', count: 26, lane: 1, gap: 0.45 }],
  [{ foe: 'worm', count: 14, lane: 0, gap: 1 }, { foe: 'ransom', count: 1, lane: 0, gap: 1, after: 8 }],
  [{ foe: 'sniffer', count: 3, lane: 2, gap: 4 }, { foe: 'worm', count: 14, lane: 1, gap: 1.1 }],
  [{ foe: 'rootkit', count: 7, lane: 0, gap: 2.2 }, { foe: 'bot', count: 22, lane: 2, gap: 0.5, after: 5 }],
  [{ foe: 'bot', count: 36, lane: 1, gap: 0.3 }, { foe: 'bot', count: 36, lane: 2, gap: 0.3, after: 4 }],
  [{ foe: 'ransom', count: 3, lane: 0, gap: 6 }, { foe: 'worm', count: 20, lane: 1, gap: 0.9 }],
  [{ foe: 'sniffer', count: 4, lane: 1, gap: 3 }, { foe: 'rootkit', count: 9, lane: 2, gap: 1.8, after: 3 }],
  [{ foe: 'worm', count: 22, lane: 0, gap: 0.8 }, { foe: 'bot', count: 34, lane: 2, gap: 0.35, after: 8 }],
  [{ foe: 'ransom', count: 3, lane: 1, gap: 5 }, { foe: 'sniffer', count: 2, lane: 0, gap: 6, after: 4 }, { foe: 'worm', count: 18, lane: 2, gap: 0.9 }],
  [{ foe: 'bot', count: 50, lane: 0, gap: 0.24 }, { foe: 'rootkit', count: 8, lane: 1, gap: 2, after: 6 }],
  [{ foe: 'ransom', count: 4, lane: 2, gap: 4 }, { foe: 'worm', count: 24, lane: 0, gap: 0.7 }, { foe: 'bot', count: 30, lane: 1, gap: 0.35, after: 8 }],
  [{ foe: 'rootkit', count: 8, lane: 0, gap: 1.6 }, { foe: 'sniffer', count: 4, lane: 2, gap: 3 }, { foe: 'ransom', count: 3, lane: 1, gap: 5, after: 6 }, { foe: 'bot', count: 30, lane: 2, gap: 0.3, after: 12 }],
  [{ foe: 'zeroday', count: 1, lane: 0, gap: 1, after: 8 }, { foe: 'sniffer', count: 3, lane: 1, gap: 4 }, { foe: 'worm', count: 24, lane: 2, gap: 0.8, after: 5 }, { foe: 'bot', count: 30, lane: 1, gap: 0.4, after: 14 }],
]

export const START = { credits: 190, integrity: 20, rest: 28 }
/** How much tougher each wave's malware is than the one before. */
export const GROWTH = 0.08
