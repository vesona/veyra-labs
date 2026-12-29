/** What the server's PowerShell window understands beyond the jobs' own commands, printed the way Windows does. */
import { expect, test } from '@playwright/test'
import { jobs } from '../src/cases/clinicSite'
import { run } from '../src/cases/powershell'
import { readFilter, wildcard } from '../src/site/psline'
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
  expect(typed('Get-LocalUser | Where-Object { -not $_.Enabled } | Measure-Object').out).toContain('Count    : 1')
  expect(typed('(Get-Service ClinicStock).Status').out).toBe('Stopped')
})

test('a filter takes brackets and -not, and -and and -or in the order they are written', () => {
  const names = (test: string) => typed(`Get-Service | ? { ${test} } | Select-Object -ExpandProperty Name`).out.split('\n')
  // PowerShell gives -and and -or the same weight, so the last test holds for all of what came before it.
  expect(names("$_.Name -eq 'LanmanServer' -or $_.Name -eq 'ClinicStock' -and $_.Status -eq 'Stopped'")).toEqual(['ClinicStock'])
  expect(names("$_.Name -eq 'LanmanServer' -or ($_.Name -eq 'ClinicStock' -and $_.Status -eq 'Stopped')").sort()).toEqual(['ClinicStock', 'LanmanServer'])
  expect(names("!($_.Status -eq 'Running') -and $_.Name -like 'Clinic*'")).toEqual(['ClinicStock'])
  expect(typed("Get-Service | ? { -not $_.Status -eq 'Running' }").out).toContain('Put the test in brackets')
  expect(typed("Get-Service | ? { $_.Status -eq 'Running' ) }").out).toContain('This server simulates Where-Object as')
})

test('sizes such as 1KB are numbers', () => {
  const sizes = readFilter('$_.Length -gt 1KB')
  if ('error' in sizes) throw new Error(sizes.error)
  expect(['900', '1024', '1025', '20000'].filter((n) => sizes.passes(() => n))).toEqual(['1025', '20000'])
})

test('a real command that is not simulated is not called unknown', () => {
  expect(typed('dcdiag /q').out).toContain('dcdiag is a real command, but it is not simulated')
  expect(typed('Get-Nothing').out).toContain("The term 'Get-Nothing' is not recognized")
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
  expect(typed('Test-NetConnection server -Port 81').out).toMatch(/TcpTestSucceeded +: False/)
  expect(typed('Resolve-DnsName intranet').out).toContain('192.168.10.10')
  expect(typed('ipconfig /flushdns').out).toContain('Successfully flushed')
  expect(typed('ipconfig /flushdns').out).not.toContain('IPv4 Address')
})

test('sc.exe changes a service, with or without the space after start=', () => {
  expect(typed('sc.exe config ClinicStock start=auto').site.devices.server.services!.ClinicStock.start).toBe('auto')
  expect(typed('sc.exe config ClinicStock start auto').site.devices.server.services!.ClinicStock.start).toBe('manual')
  expect(typed('sc.exe config ClinicStock start=sometimes').out).toContain('Invalid start= field')
  const fixed = typed('sc.exe config ClinicStock start= auto', 'sc.exe start ClinicStock')
  expect(fixed.site.devices.server.services!.ClinicStock).toEqual({ state: 'running', start: 'auto' })
})

test('files are listed, sorted and searched as the disk lesson does it', () => {
  const big = typed('Get-ChildItem C:\\ -Recurse -File | Sort-Object Length -Descending | Select-Object -First 1').out
  expect(big).toContain('handover.txt')
  expect(big).not.toContain('stock.csv')
  expect(typed('Get-ChildItem C:\\ -Directory').out).toContain('Shares')
  expect(typed('Get-Content C:\\Stock\\stock.csv | Select-String gauze').out).toBe('gauze swabs,A1,240')
  expect(typed('Get-Content C:\\Stock\\stock.csv -Tail 1').out).toBe('sharps bins,B3,7')
})

test('events and firewall rules can be filtered, and > is refused plainly', () => {
  expect(typed('Get-WinEvent -LogName Security | Where-Object Id -eq 4625').out).not.toContain('4725')
  expect(typed('Get-NetFirewallRule -DisplayName File*').out).toContain('SMB-In')
  expect(typed('Get-Service > C:\\x.txt').out).toContain('does not simulate writing output')
  expect(typed('Get-LocalUser jmorgan | Format-List *').out).toMatch(/SID +: S-1-5-21-/)
})

test('a name that is not there does not hide the ones that are', () => {
  const found = typed('Get-Service Nothing, ClinicStock').out
  expect(found).toContain("Cannot find any service with service name 'nothing'")
  expect(found).toContain('Clinic Stock')
  expect(typed('Start-Service Nothing, ClinicStock').site.devices.server.services!.ClinicStock.state).toBe('running')
  expect(typed('Set-Service Nothing -StartupType Manual').out).toContain("was not found on computer '.'")
  const all = typed('Get-Service').out
  expect(all.indexOf('ClinicStock')).toBeLessThan(all.indexOf('LanmanServer'))
})

test('a pattern with * and ? fits as PowerShell reads it, and many stars do not freeze the page', () => {
  for (const [text, pattern] of [['Priya Shah', 'priya*'], ['Priya Shah', '*SHAH'], ['Priya Shah', 'P?iya*h*'], ['a.b', 'a.b'], ['', '*'], ['aab', '*ab']])
    expect(wildcard(pattern).test(text), `${text} like ${pattern}`).toBe(true)
  for (const [text, pattern] of [['Priya Shah', 'priya'], ['Priya Shah', '*sha'], ['axb', 'a.b'], ['', '?'], ['ab', 'a?b']])
    expect(wildcard(pattern).test(text), `${text} like ${pattern}`).toBe(false)
  const before = performance.now()
  expect(wildcard('*a*a*a*a*a*a*a*ab').test('a'.repeat(5000))).toBe(false)
  expect(performance.now() - before).toBeLessThan(1000)
})
