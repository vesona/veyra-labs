import { expect, test } from '@playwright/test'
import { jobs, verdict } from '../src/cases/clinicSite'
import { done, run } from '../src/cases/powershell'
import { entry } from '../src/site/disk'
import type { Site } from '../src/site/model'

// The server's second disk, with no browser: from offline to a drive with files on it, and away again.
const after = (site: Site, ...lines: string[]) => lines.reduce((s, line) => run(s, line).site, site)
const out = (site: Site, line: string) => run(site, line).out.join('\n')
const ready = ['Set-Disk -Number 1 -IsOffline $false', 'Initialize-Disk -Number 1 -PartitionStyle GPT', 'New-Partition -DiskNumber 1 -UseMaximumSize -AssignDriveLetter', 'Format-Volume -DriveLetter D -FileSystem NTFS -NewFileSystemLabel Backup']

test('a new disk is brought online, partitioned and formatted, and takes files', () => {
  const site = jobs.share.site()
  expect(out(site, 'Get-Disk')).toContain('Offline')
  expect(out(site, ready[1])).toContain('offline')
  expect(out(site, 'Test-Path D:\\')).toContain('False')
  const made = after(site, ...ready)
  expect(out(made, 'Get-Volume')).toContain('Backup')
  const copied = after(made, 'Copy-Item C:\\Stock\\stock.csv D:\\stock.csv')
  expect(entry(copied, 'server', 'D:\\stock.csv')).toEqual(entry(copied, 'server', 'C:\\Stock\\stock.csv'))
  expect(out(copied, 'Get-ChildItem D:\\')).toContain('stock.csv')
  // Offline, the drive is gone; back online, the files are still there.
  const off = after(copied, 'Set-Disk -Number 1 -IsOffline $true')
  expect(out(off, 'Get-Volume')).not.toContain('Backup')
  expect(out(after(off, 'Set-Disk -Number 1 -IsOffline $false'), 'Get-ChildItem D:\\')).toContain('stock.csv')
  expect(done(site, made).map((s) => s.command)).toEqual(expect.arrayContaining(ready.slice(0, 2)))
  // None of this touches what the job is about.
  expect(verdict('share', made)).toBe(verdict('share', site))
})

test('the system disk is left alone, and removing a volume removes its files', () => {
  const site = after(jobs.share.site(), ...ready, 'Copy-Item C:\\Stock\\stock.csv D:\\stock.csv')
  expect(out(site, 'Format-Volume -DriveLetter C')).toContain('left as it is')
  const gone = after(site, 'Remove-Partition -DriveLetter D')
  expect(entry(gone, 'server', 'D:\\stock.csv')).toBeUndefined()
  expect(entry(gone, 'server', 'C:\\Stock\\stock.csv')).toBeTruthy()
})
