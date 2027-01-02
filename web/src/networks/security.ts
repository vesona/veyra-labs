/** Port security as time passes: a secure port learns who is there, and acts on somebody it does not know. */
import { switchAt, type Switch, type World } from './model'
import { flood, macOf, portUp } from './vlans'

/** The addresses that arrive at each port of a switch, by port, if every computer and router says something. */
export function heardAt(w: World, id: string, unguarded = true) {
  const found: Record<string, { mac: string; vlan: number }[]> = {}
  for (const [node, n] of Object.entries(w.nodes)) {
    const speakers = n.kind === 'host' ? [undefined] : n.kind === 'router' ? Object.entries(n.running.ifaces).filter(([, i]) => i.up && i.ip !== undefined).map(([name]) => name) : []
    for (const iface of speakers) {
      for (const l of flood(w, { node, iface }, undefined, unguarded).learnt) {
        const mac = macOf(w, node), at = (found[l.port] ??= [])
        if (l.node === id && !at.some((e) => e.mac === mac && e.vlan === l.vlan)) at.push({ mac, vlan: l.vlan })
      }
    }
  }
  return found
}

/** A port that goes down forgets what it learned, and the violation that switched it off. */
export function forget(s: Switch, port: string) {
  delete s.errored?.[port]
  delete s.violations?.[port]
  delete s.learned?.[port]
}

/** Run after a command. Changes the world given: it is the copy the command line works on. */
export function settle(w: World) {
  for (const [id, s] of Object.entries(w.nodes)) {
    if (s.kind !== 'switch' || !Object.values(s.running.ports).some((p) => p.security?.on)) continue
    const heard = heardAt(w, id)
    for (const [port, p] of Object.entries(switchAt(w, id).running.ports)) {
      const x = p.security
      if (!x?.on || !portUp(s, port)) continue
      let strangers = false
      for (const { mac } of heard[port] ?? []) {
        const learned = s.learned?.[port] ?? []
        if (x.macs.some((m) => m.mac === mac) || learned.includes(mac)) continue
        if (x.macs.length + learned.length >= x.max) strangers = true
        else if (x.sticky) x.macs.push({ mac, sticky: true })
        else (s.learned ??= {})[port] = [...learned, mac]
      }
      if (!strangers || x.violation === 'protect') continue
      ;(s.violations ??= {})[port] ||= 1
      if (x.violation === 'shutdown') (s.errored ??= {})[port] = true
    }
  }
}
