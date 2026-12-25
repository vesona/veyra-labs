import { expect, test } from '@playwright/test'
import { jobs, verdict } from '../src/cases/clinicSite'
import { done, run } from '../src/cases/powershell'
import type { Site } from '../src/site/model'

// The server's own firewall, with no browser: what is typed changes what the clinic can reach, and grading sees it.
const after = (site: Site, ...lines: string[]) => lines.reduce((s, line) => run(s, line).site, site)
const out = (site: Site, line: string) => run(site, line).out.join('\n')
const SMB = '"File and Printer Sharing (SMB-In)"'

/** The share job, put right. */
const fixed = () => after(jobs.share.site(), 'Grant-SmbShareAccess -Name Projects -AccountName "Project Team" -AccessRight Change -Force')

test('closing file sharing in the firewall stops people saving over the network', () => {
  expect(verdict('share', fixed())).toBe('fixed')
  const shut = after(fixed(), `Disable-NetFirewallRule -DisplayName ${SMB}`)
  expect(verdict('share', shut)).toBe('broken')
  expect(verdict('share', after(shut, `Enable-NetFirewallRule -DisplayName ${SMB}`))).toBe('fixed')
  expect(verdict('share', after(shut, 'New-NetFirewallRule -DisplayName smb -Protocol TCP -LocalPort 445'))).toBe('fixed')
  expect(verdict('share', after(shut, 'Set-NetFirewallProfile -All -Enabled False'))).toBe('fixed')
  // A rule that blocks beats the one that allows.
  expect(verdict('share', after(fixed(), 'New-NetFirewallRule -DisplayName no -Protocol TCP -LocalPort 445 -Action Block'))).toBe('broken')
})

test('outbound rules stop names being looked up and pings leaving', () => {
  const site = jobs.share.site()
  expect(out(site, 'ping router')).toContain('Received = 4')
  expect(out(after(site, 'New-NetFirewallRule -DisplayName quiet -Direction Outbound -Protocol ICMPv4 -Action Block'), 'ping router')).toContain('General failure')
  expect(out(after(site, 'New-NetFirewallRule -DisplayName nodns -Direction Outbound -Protocol UDP -RemotePort 53 -Action Block'), 'nslookup intranet')).toContain('did not answer')
})

test('rules are listed, checked and written down as commands', () => {
  const site = jobs.share.site()
  expect(out(site, 'Get-NetFirewallRule')).toContain('File and Printer Sharing (SMB-In)')
  expect(out(site, 'Get-NetFirewallProfile')).toContain('DefaultInboundAction  : Block')
  expect(out(site, 'Remove-NetFirewallRule -DisplayName nothing')).toContain('No MSFT_NetFirewallRule objects found')
  expect(out(site, 'New-NetFirewallRule -DisplayName x -LocalPort 80')).toContain('A port needs -Protocol')
  const made = after(site, 'New-NetFirewallRule -DisplayName Web -Protocol TCP -LocalPort 80')
  expect(done(site, made).map((s) => s.command)).toContain('New-NetFirewallRule -DisplayName "Web" -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow')
  // Put back as it was, the server is as if nobody had touched it.
  expect(after(made, 'Remove-NetFirewallRule -DisplayName Web').devices.server.hostFirewall).toBeUndefined()
})
