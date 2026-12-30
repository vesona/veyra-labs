import { addressOf, linked, vlanOf, type Site } from '../model'
import { arrives, heardForAddress, OUTSIDE, PROBES, talks, unsavedRouter, type Flow, type Line, type RouterConfig } from '../router'
import type { Scenario, Task } from '../scenario'
import { reachesStock, warehouse } from '../warehouse'

/** What a day on the internet needs: names, pages, and pages again. */
const WEB: Flow[] = [{ proto: 'udp', port: 53 }, { proto: 'tcp', port: 80 }, { proto: 'tcp', port: 443 }]
const PICTURE: Flow = { proto: 'tcp', port: 554 }
const flowName = (f: Flow) => f.port ? `${f.proto.toUpperCase()} ${f.port}` : 'ping'

const routed = (site: Site, id: string) => linked(site, id) && vlanOf(site, 'router') === 'trunk'
export const online = (site: Site, id: string) => routed(site, id) && WEB.every((f) => talks(site, addressOf(site, id), OUTSIDE, f))
export const watching = (site: Site) => routed(site, 'office') && routed(site, 'camera') && talks(site, addressOf(site, 'office'), addressOf(site, 'camera'), PICTURE)

/** The first way in that is still open from one device to any of the others, in words. */
function wayIn(site: Site, from: string, to: string[]) {
  for (const id of to) {
    const flow = PROBES.find((f) => arrives(site, addressOf(site, from), addressOf(site, id), f))
    if (flow) return `the ${site.devices[from].name} can still send to the ${site.devices[id].name} (${flowName(flow)})`
  }
}
const STOCK = ['server', 'office', 'scanners', 'printer']
const check = (wrong: string | undefined, good: string) => ({ ok: !wrong, detail: wrong ?? good })

const surfs = (id: string, name: string): Task => ({
  name, check: (site) => {
    const stopped = WEB.find((f) => !talks(site, addressOf(site, id), OUTSIDE, f))
    return check(!routed(site, id) ? 'no way to the router' : stopped && `${flowName(stopped)} ${arrives(site, addressOf(site, id), OUTSIDE, stopped) ? 'goes out and its answer does not come back' : 'does not get out'}`, 'names and web pages work')
  },
})

const host = (ip: string) => ({ net: ip.split('.').reduce((n, p) => n * 256 + Number(p), 0), wild: 0 })
const lan = (vlan: number) => ({ ...host(`192.168.${vlan}.0`), wild: 255 })

export const rulesBack: Scenario = {
  id: 'warehouse-router',
  title: 'The router that lets everyone in',
  brief: 'Wednesday 10:10. The internet provider replaced the warehouse’s router yesterday. The old one kept the networks apart. The new one passes everything on, so a visitor’s phone can open the stock system. Write the router’s access lists again, without stopping anybody’s work. Start with the work order and the address plan at the cabinet.',
  // The provider left one list behind, whose first line lets everything through.
  site: () => {
    const line = (seq: number, allow: boolean, to: Line['to']): Line => ({ seq, allow, proto: 'ip', from: { net: 0, wild: 0xffffffff }, to })
    const config: RouterConfig = {
      ports: [{ vlan: 10, address: '192.168.10.1' }, { vlan: 20, address: '192.168.20.1', in: 'VISITORS' }, { vlan: 30, address: '192.168.30.1' }],
      lists: { VISITORS: { lines: [line(10, true, { net: 0, wild: 0xffffffff }), line(20, false, lan(10))] } },
    }
    return { ...warehouse(), job: 'router', clock: Date.UTC(2026, 2, 11, 10, 10), router: { name: 'r-kestrel', running: config, startup: structuredClone(config) } }
  },
  tasks: [
    { name: 'Visitors reach none of the company’s devices', check: (s) => check(wayIn(s, 'guest', [...STOCK, 'camera']), 'nothing gets through') },
    surfs('guest', 'Visitors still have the internet'),
    { name: 'The office PC sees the bay camera', check: (s) => check(watching(s) ? undefined : arrives(s, addressOf(s, 'office'), addressOf(s, 'camera'), PICTURE) ? 'the question gets there and the picture does not come back' : 'the office PC does not get through to the camera', 'the picture is live') },
    { name: 'No other stock device reaches the camera', check: (s) => check(STOCK.filter((id) => id !== 'office').map((id) => wayIn(s, id, ['camera'])).find(Boolean), 'only the office PC') },
    { name: 'The camera starts no connection of its own', check: (s) => {
      const out = [...WEB, ...PROBES].find((f) => arrives(s, addressOf(s, 'camera'), OUTSIDE, f))
      return check(wayIn(s, 'camera', [...STOCK, 'guest']) ?? (out && `it can still send to the internet (${flowName(out)})`), 'it only answers')
    } },
    { name: 'Every network can still get addresses', check: (s) => {
      const deaf = [10, 20, 30].filter((vlan) => !heardForAddress(s, vlan))
      return check(deaf.length ? `the router drops the requests from VLAN ${deaf.join(', ')}, so devices there lose their address when it runs out` : undefined, 'the router hears them')
    } },
    surfs('office', 'The stock network still has the internet'),
    reachesStock('printer', 'Label printer'), reachesStock('scanners', 'Scanner access point'),
    { name: 'The router’s configuration is saved', check: (s) => check(unsavedRouter(s) ? 'changes would be lost in a power cut' : undefined, 'saved') },
  ],
  lessons: (failed) => {
    const about = (words: string) => failed.some((name) => name.includes(words))
    return [
      about('Visitors reach none') && 'A list is read from the top, and the first line that fits decides. A line that lets everything through has to come after the ones that stop something. Deny the visitors’ way to 192.168.10.0 and 192.168.30.0 first, then permit the rest.',
      about('internet') && 'Every list ends in an unwritten “deny everything”. A list that only denies therefore stops the internet too, so it needs “permit ip” for that network at the end.',
      about('office PC sees') && 'An access list remembers nothing. The question from the office PC and the picture coming back are judged apart, so the cameras’ list needs a line for the answers: “permit tcp host 192.168.30.61 eq 554 host 192.168.10.21 established”.',
      about('No other stock') && 'Permit the office PC to the camera, then deny the rest of 192.168.10.0 to 192.168.30.0. This can be a list on the way in from STOCK or on the way out to CAMERAS.',
      about('starts no connection') && '“established” lets through only TCP packets that belong to a conversation already begun. With that and no other permit, the camera can answer and cannot begin.',
      about('get addresses') && 'A list on the way in also filters what is meant for the router itself. A device asking for an address sends from 0.0.0.0 port 68 to 255.255.255.255 port 67, so a strict list needs “permit udp any eq bootpc any eq bootps”.',
      about('saved') && '“write memory” on the router keeps its lists after a restart. The switch has its own configuration.',
    ].filter(Boolean) as string[]
  },
}
