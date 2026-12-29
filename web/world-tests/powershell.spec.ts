/** What the server's PowerShell window understands beyond the jobs' own commands, printed the way Windows does. */
import { expect, test } from '@playwright/test'
import { jobs } from '../src/cases/clinicSite'
import { run } from '../src/cases/powershell'
import { run as secops } from '../src/secops/sim'

const typed = (...lines: string[]) => {
  let shell = run(jobs.account.site(), lines[0])
  const out = [...shell.out]
  for (const line of lines.slice(1)) {
    shell = run(shell.site, line, shell.pending, shell.vars)
    out.push(...shell.out)
  }
  return { site: shell.site, out: out.join('\n') }
}

test('Where-Object filters, in both of its forms', () => {
  for (const line of ['Get-Service | Where-Object Status -eq Stopped', "Get-Service | ? { $_.Status -eq 'Stopped' }"]) {
    expect(typed(line).out).toContain('Clinic Stock')
    expect(typed(line).out).not.toContain('LanmanServer')
  }
  expect(typed('Get-LocalUser | Where-Object { -not $_.Enabled } | Measure-Object').out).toContain('Count : 1')
  expect(typed('(Get-Service ClinicStock).Status').out).toBe('Stopped')
})

test('a property the server does not keep is said, not answered with nothing', () => {
  expect(typed('Get-Service | Where-Object Colour -eq red').out).toContain('does not keep the property Colour')
  expect(secops('rds', 'Get-Service | Where-Object Status -eq Running', jobs.account.site()).out.join()).toContain('does not simulate Where-Object')
})

test('names with * and lists, and a service handed on to Start-Service', () => {
  expect(typed('Get-Service *stock*').out).toContain('ClinicStock')
  expect(typed('Get-Service ClinicStock, LanmanServer').out).toContain('LanmanServer')
  expect(typed('Get-Service ClinicStock | Start-Service').site.devices.server.services!.ClinicStock.state).toBe('running')
})

test('the network is asked the PowerShell way', () => {
  expect(typed('Test-NetConnection server -Port 445').out).toContain('TcpTestSucceeded : True')
  expect(typed('Test-NetConnection server -Port 81').out).toContain('TcpTestSucceeded : False')
  expect(typed('Resolve-DnsName intranet').out).toContain('192.168.10.10')
  expect(typed('ipconfig /flushdns').out).toContain('Successfully flushed')
  expect(typed('ipconfig /flushdns').out).not.toContain('IPv4 Address')
})

test('sc.exe changes a service and wants its space', () => {
  expect(typed('sc.exe config ClinicStock start=auto').site.devices.server.services!.ClinicStock.start).toBe('manual')
  const fixed = typed('sc.exe config ClinicStock start= auto', 'sc.exe start ClinicStock')
  expect(fixed.site.devices.server.services!.ClinicStock).toEqual({ state: 'running', start: 'auto' })
})
