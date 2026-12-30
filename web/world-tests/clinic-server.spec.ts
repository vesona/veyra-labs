/** The clinic's two jobs about the server itself: the way back onto the network, and a nightly copy that keeps working. */
import { expect, test } from '@playwright/test'
import { asks, jobs, verdict, type JobId } from '../src/cases/clinicSite'
import { cases } from '../src/cases/problems'
import { run, type Shell } from '../src/cases/powershell'
import type { Site } from '../src/site/model'

function type(job: JobId, lines: string[], from: Site = jobs[job].site()) {
  let shell: Shell = { site: from, out: [] }
  const out: string[] = []
  for (const line of lines) { shell = run(shell.site, line, shell.pending, shell.vars, shell.cwd); out.push(...shell.out) }
  return { site: shell.site, out: out.join('\n'), how: verdict(job, shell.site), failed: jobs[job].tasks.filter((t) => !t.check(shell.site).ok).map((t) => t.name) }
}

const ADDRESS = 'netsh interface ip set address "Ethernet" dhcp', DNS = 'netsh interface ip set dns "Ethernet" dhcp', RULE = 'Disable-NetFirewallRule -DisplayName "Workshop: no file sharing"'

test('the server comes back when the address, the names and the firewall rule are right', () => {
  expect(type('network', []).how).toBe('broken')
  expect(type('network', [ADDRESS, DNS, RULE]).failed).toEqual([])
  // By hand, and by deleting the rule: also right.
  expect(type('network', ['netsh interface ip set address "Ethernet" static 192.168.10.10 255.255.255.0 192.168.10.1', 'netsh interface ip set dns "Ethernet" static 192.168.10.1', 'Remove-NetFirewallRule -DisplayName "Workshop: no file sharing"']).how).toBe('fixed')
})

test('each forgotten part, a wrong address and an open firewall are told apart', () => {
  expect(type('network', [ADDRESS, DNS]).failed).toEqual(['Ana can open Projects by the server’s name'])
  expect(type('network', [ADDRESS, RULE]).failed).toEqual(['The server can look up names'])
  // On the network, and not where its name leads.
  expect(type('network', ['netsh interface ip set address "Ethernet" static 192.168.10.44 255.255.255.0 192.168.10.1', DNS, RULE]).failed).toEqual(['Ana can open Projects by the server’s name'])
  const off = type('network', [ADDRESS, DNS, 'Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled False'])
  expect(off.failed, off.out).toEqual(['The server’s firewall is on'])
  expect(off.how).toBe('unsafe')
})

const DISK = ['Set-Disk -Number 1 -IsOffline $false', 'Initialize-Disk -Number 1 -PartitionStyle GPT', 'New-Partition -DiskNumber 1 -UseMaximumSize -DriveLetter E', 'Format-Volume -DriveLetter E -FileSystem NTFS -NewFileSystemLabel Backup']
const nightly = (name: string, command: string, at = '22:00') => [`schtasks /create /tn ${name} /tr "${command}" /sc daily /st ${at}`, `Start-ScheduledTask -TaskName ${name}`]

test('a nightly copy passes however it is made', () => {
  expect(type('backup', []).how).toBe('broken')
  expect(type('backup', [...DISK, ...nightly('Letters', 'robocopy C:\\Shares\\Projects E:\\Projects /E'), ...nightly('Stock', 'robocopy C:\\Stock E:\\Stock stock.csv', '23:30')]).failed).toEqual([])
  expect(type('backup', [...DISK, ...nightly('All', 'robocopy C:\\Shares E:\\Copy\\Shares /MIR; robocopy C:\\Stock E:\\Copy\\Stock /MIR', '02:00')]).failed).toEqual([])
  expect(type('backup', [...DISK, ...nightly('Letters', 'Copy-Item C:\\Shares\\Projects E:\\ -Recurse -Force'), ...nightly('Stock', 'Copy-Item C:\\Stock\\stock.csv E:\\')]).failed).toEqual([])
})

test('a copy that is no use tomorrow does not pass', () => {
  const letters = nightly('Letters', 'robocopy C:\\Shares\\Projects E:\\Projects /E'), stock = nightly('Stock', 'robocopy C:\\Stock E:\\Stock')
  // Made once by hand, and nothing runs at night.
  expect(type('backup', [...DISK, 'robocopy C:\\Shares\\Projects E:\\Projects /E', 'robocopy C:\\Stock E:\\Stock']).failed).toHaveLength(3)
  // In the middle of the day.
  expect(type('backup', [...DISK, ...letters, ...nightly('Stock', 'robocopy C:\\Stock E:\\Stock', '12:00')]).failed).toEqual(['Tonight, the changed stock list is copied'])
  // Never tried.
  expect(type('backup', [...DISK, ...letters, stock[0]]).failed).toEqual(['The copy has run once and worked'])
  // One file of the folder instead of the folder.
  expect(type('backup', [...DISK, ...stock, ...nightly('Letters', 'Copy-Item C:\\Shares\\Projects\\referral.docx E:\\')]).failed).toEqual(['Tonight, today’s letter is copied'])
  // Onto the same disk.
  expect(type('backup', [...DISK, ...nightly('All', 'robocopy C:\\Shares C:\\Copy /E')]).failed).toContain('Tonight, today’s letter is copied')
})

test('robocopy and Copy-Item behave as they do on Windows', () => {
  const ready = type('backup', DISK).site
  const twice = type('backup', ['robocopy C:\\Stock E:\\Stock /E', 'robocopy C:\\Stock E:\\Stock /E'], ready)
  expect(twice.out).toMatch(/Files : +2 +2 +0 +0[\s\S]*Files : +2 +0 +2 +0/)
  const extra = type('backup', ['Remove-Item C:\\Stock\\readme.txt', 'robocopy C:\\Stock E:\\Stock /MIR'], twice.site)
  expect(extra.site.devices.server.disk).not.toHaveProperty('E:\\Stock\\readme.txt')
  expect(type('backup', ['robocopy C:\\Nowhere E:\\Stock']).out).toContain('ERROR 2')
  // Without -Recurse only the folder itself is made; again without -Force it complains and still copies.
  expect(type('backup', ['Copy-Item C:\\Stock E:\\'], ready).site.devices.server.disk).not.toHaveProperty('E:\\Stock\\stock.csv')
  const again = type('backup', ['Copy-Item C:\\Stock E:\\ -Recurse', 'Copy-Item C:\\Stock E:\\ -Recurse'], ready)
  expect(again.out).toContain('already exists')
  expect(again.site.devices.server.disk).toHaveProperty(['E:\\Stock\\stock.csv'])
})

test('paths in the clinic’s texts are written as Windows writes them', () => {
  const words = JSON.stringify([asks, cases, Object.values(jobs).map((j) => j.tasks.map((t) => t.name))]).replaceAll('\\\\', '\\')
  expect(words).not.toMatch(/[A-Za-z:]\\\\[A-Za-z]/)
})
