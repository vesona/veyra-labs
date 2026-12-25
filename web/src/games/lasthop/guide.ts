/** The one line under the floor. It teaches the first steps by watching what is done, then names what is coming. */
import type { Foe, Kind } from './level.ts'
import { fed, ports, preview, type Run } from './sim.ts'

export type Tool = 'cable' | 'fiber' | 'tap' | Kind | 'remove'

export const NOTES: Record<Foe, string> = {
  worm: 'Worms are plain malware. A firewall deals with them.',
  bot: 'Bots are weak but many. Firewalls handle crowds better than scanners.',
  ransom: 'Ransomware is slow and very tough. A scanner hits it hard.',
  rootkit: 'Rootkits are hidden. Only a scanner with packets can show them.',
  sniffer: 'Sniffers cut the cable they walk over. Keep a second route, or use fiber.',
  zeroday: 'A zero-day: huge, barely slowed, and it splits into bots when stopped.',
}

const TIPS = [
  'Orange packets are waiting: that cable is full. Lay a second route or use fiber.',
  'Packets no device needs go to the server and earn credits.',
  'Click a device to upgrade it, or to give it packets first.',
  'Sending a wave early pays a credit for every second saved.',
]

export function coach(run: Run, tool: Tool | undefined): string {
  if (run.state !== 'playing') return ''
  const taps = run.built.filter((b) => b.kind === 'tap'), devices = run.built.filter((b) => b.kind !== 'tap')
  if (!taps.length) return tool === 'tap' ? 'Click one of the dashed rings. The one at the top right is closest to the server.' : 'Start with a tap: press 3, then click a dashed ring. Taps send packets.'
  if (!taps.some((t) => ports(run, t).length)) return 'Now press 1 and drag cable from the tap to the server.'
  if (!devices.length) return 'Press 4 and place a firewall beside the lane marked with a red ring.'
  const supplied = fed(run)
  if (devices.some((d) => !ports(run, d).some((i) => supplied.has(i)))) return 'A device marked ! gets no packets. Run cable from a tap until it touches the device.'
  if (!run.wave) return 'It is connected. Press N, or Start wave, when you are ready.'
  const next = preview(run)
  const fresh = next.find((g) => g.foe !== 'worm')
  if (fresh && !run.coming.length) return NOTES[fresh.foe]
  const unseen = run.enemies.find((e) => e.foe !== 'worm')
  if (unseen) return NOTES[unseen.foe]
  return TIPS[run.wave % TIPS.length]
}
