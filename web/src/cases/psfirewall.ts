/** The NetSecurity cmdlets for the server's own firewall (site/hostFirewall.ts). */
import { IN_USE, PROFILES, standard, type HostRule, type Profile, type Protocol } from '../site/hostFirewall'
import { setHostFirewall, type Site } from '../site/model'
import { list, wildcard, type Args } from '../site/psline'

const rule = ['displayname', 'name']
/** Each command's parameters that take a value. */
export const firewallParams: Record<string, [string[], string[]?]> = {
  'get-netfirewallrule': [rule],
  'new-netfirewallrule': [['displayname', 'name', 'direction', 'action', 'protocol', 'localport', 'remoteport', 'enabled', 'profile', 'description']],
  'set-netfirewallrule': [[...rule, 'enabled', 'action']],
  'enable-netfirewallrule': [rule],
  'disable-netfirewallrule': [rule],
  'remove-netfirewallrule': [rule],
  'get-netfirewallprofile': [['name', 'profile']],
  'set-netfirewallprofile': [['name', 'profile', 'enabled'], ['all']],
}
export const firewallNames = ['Get-NetFirewallRule', 'New-NetFirewallRule', 'Set-NetFirewallRule', 'Enable-NetFirewallRule', 'Disable-NetFirewallRule',
  'Remove-NetFirewallRule', 'Get-NetFirewallProfile', 'Set-NetFirewallProfile']

const oneOf = <T extends string>(all: readonly T[], given: string) => all.find((v) => v.toLowerCase() === given.toLowerCase())
const truth = (value: string) => (/^\$?true$/i.test(value) ? true : /^\$?false$/i.test(value) ? false : undefined)

const table = (rules: HostRule[]) => {
  const rows = [['DisplayName', 'Enabled', 'Direction', 'Action', 'Protocol', 'Port'], ...rules.map((r) => [r.name, r.enabled ? 'True' : 'False', r.direction, r.action, r.protocol, `${r.port ?? 'Any'}`])]
  const wide = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)))
  const line = (row: string[]) => row.map((cell, i) => cell.padEnd(wide[i])).join(' ').trimEnd()
  return ['', line(rows[0]), line(wide.map((w) => '-'.repeat(w))), ...rows.slice(1).map(line), '']
}

const row = (r: HostRule): [string, string][] => [['DisplayName', r.name], ['Enabled', r.enabled ? 'True' : 'False'], ['Direction', r.direction], ['Action', r.action]]

export function firewallCommand(site: Site, name: string, { named, loose }: Args, fail: (...out: string[]) => { site: Site; out: string[] }): { site: Site; out: string[]; rows?: [string, string][][]; columns?: string[] } {
  const firewall = site.devices.server.hostFirewall ?? standard
  const keep = (rules: HostRule[], off = firewall.off) => setHostFirewall(site, 'server', { off, rules })
  const show = (out: string[]) => ({ site, out })

  if (name.endsWith('profile')) {
    const given = list(named.profile ?? named.name ?? loose[0]).flatMap((names) => names.split(/[,\s]+/)).filter(Boolean)
    const asked = 'all' in named || !given.length ? PROFILES : given.map((p) => oneOf(PROFILES, p))
    if (asked.includes(undefined)) return fail('The profile is Domain, Private or Public.')
    if (name === 'get-netfirewallprofile') {
      return show((asked as Profile[]).flatMap((p) => ['', `Name                  : ${p}`, `Enabled               : ${firewall.off.includes(p) ? 'False' : 'True'}`,
        'DefaultInboundAction  : Block', 'DefaultOutboundAction : Allow', `InUse                 : ${p === IN_USE ? 'True' : 'False'}`]).concat(''))
    }
    const on = truth(named.enabled ?? '')
    if (on === undefined) return fail('Say -Enabled True or -Enabled False.')
    if (!given.length && !('all' in named)) return fail('Name the profile with -Profile, or give -All.')
    const off = PROFILES.filter((p) => ((asked as Profile[]).includes(p) ? !on : firewall.off.includes(p)))
    return { site: keep(firewall.rules, off), out: [] }
  }

  const wanted = named.displayname ?? named.name ?? loose[0]

  if (name === 'new-netfirewallrule') {
    if (!wanted) return fail('Give the rule a name with -DisplayName.')
    const direction = oneOf(['Inbound', 'Outbound'] as const, named.direction ?? 'Inbound')
    const action = oneOf(['Allow', 'Block'] as const, named.action ?? 'Allow')
    const protocol = oneOf<Protocol>(['TCP', 'UDP', 'ICMPv4', 'Any'], named.protocol ?? 'Any')
    const given = direction === 'Outbound' ? named.remoteport : named.localport
    const port = given === undefined || /^any$/i.test(given) ? undefined : Number(given)
    if (!direction || !action || !protocol) return fail('-Direction is Inbound or Outbound, -Action Allow or Block, -Protocol TCP, UDP, ICMPv4 or Any.')
    if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) return fail('The port is a number from 1 to 65535.')
    if (port !== undefined && protocol !== 'TCP' && protocol !== 'UDP') return fail('A port needs -Protocol TCP or UDP.')
    if ((direction === 'Inbound' ? named.remoteport : named.localport) !== undefined) return fail('This server takes -LocalPort for inbound rules and -RemotePort for outbound ones.')
    const made: HostRule = { name: wanted, direction, action, protocol, port, enabled: truth(named.enabled ?? 'true') ?? true }
    return { site: keep([...firewall.rules, made]), out: table([made]) }
  }

  // Only looking takes * in a name. A change names its rule in full.
  const found = firewall.rules.filter((r) => !wanted || (name === 'get-netfirewallrule' ? wildcard(wanted).test(r.name) : r.name.toLowerCase() === wanted.toLowerCase()))
  const missing = () => fail(`No MSFT_NetFirewallRule objects found with property 'DisplayName' equal to '${wanted ?? ''}'.  Verify the value of the property and retry.`)
  if (wanted && !found.length && !(name === 'get-netfirewallrule' && /[*?]/.test(wanted))) return missing()
  if (name === 'get-netfirewallrule') return { ...show(table(found)), rows: found.map(row), columns: ['DisplayName', 'Enabled', 'Direction', 'Action'] }
  if (!wanted) return fail('Name the rule with -DisplayName, in quotes if it has spaces.')
  if (name === 'remove-netfirewallrule') return { site: keep(firewall.rules.filter((r) => !found.includes(r))), out: [] }
  const change: Partial<HostRule> = {}
  if (name === 'enable-netfirewallrule') change.enabled = true
  else if (name === 'disable-netfirewallrule') change.enabled = false
  else {
    if (named.enabled !== undefined) change.enabled = truth(named.enabled)
    if (named.action !== undefined) change.action = oneOf(['Allow', 'Block'] as const, named.action)
    if (!Object.keys(change).length || Object.values(change).some((v) => v === undefined)) return fail('Say what to set: -Enabled True or False, or -Action Allow or Block.')
  }
  return { site: keep(firewall.rules.map((r) => (found.includes(r) ? { ...r, ...change } : r))), out: [] }
}

/** The firewall's part of what was done, as typed and as clicked (see `done` in powershell.ts). */
export function firewallSteps(before: Site, after: Site, put: (command: string, click: string) => void) {
  const was = before.devices.server?.hostFirewall ?? standard, is = after.devices.server?.hostFirewall ?? standard
  for (const p of PROFILES) if (was.off.includes(p) !== is.off.includes(p)) {
    const on = !is.off.includes(p)
    put(`Set-NetFirewallProfile -Profile ${p} -Enabled ${on ? 'True' : 'False'}`, `Firewall: turn the ${p} profile ${on ? 'on' : 'off'}`)
  }
  for (const r of is.rules) {
    const old = was.rules.find((o) => o.name === r.name)
    if (!old) {
      const port = r.port === undefined ? '' : ` -${r.direction === 'Inbound' ? 'LocalPort' : 'RemotePort'} ${r.port}`
      put(`New-NetFirewallRule -DisplayName "${r.name}" -Direction ${r.direction} -Protocol ${r.protocol}${port} -Action ${r.action}`, `Firewall: new ${r.direction.toLowerCase()} rule ${r.name}`)
    } else if (old.enabled !== r.enabled) put(`${r.enabled ? 'Enable' : 'Disable'}-NetFirewallRule -DisplayName "${r.name}"`, `Firewall: ${r.enabled ? 'tick' : 'untick'} ${r.name}`)
  }
  for (const r of was.rules) if (!is.rules.some((o) => o.name === r.name)) put(`Remove-NetFirewallRule -DisplayName "${r.name}"`, `Firewall: delete ${r.name}`)
}
