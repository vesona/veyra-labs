import { expect, test } from '@playwright/test'
import { jobs } from '../src/cases/clinicSite'
import { run } from '../src/cases/powershell'

// What comes after a pipe, with no browser: it must change the printing as PowerShell would, or say that it did not.
const out = (line: string) => run(jobs.share.site(), line).out.filter(Boolean)
const first = (lines: string[]) => lines.slice(2).map((l) => l.split(/\s+/)[0])

test('Sort-Object sorts, with stopped before running as Windows orders them', () => {
  const names = out('Get-LocalUser | Sort-Object Name').slice(2).map((l) => l.split(/\s+/)[0])
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  expect(out('Get-LocalUser | Sort-Object Name -Descending').slice(2).map((l) => l.split(/\s+/)[0])).toEqual([...names].reverse())
  const states = first(out('Get-Service | sort Status'))
  expect(states).toEqual([...states].sort((a) => (a === 'Stopped' ? -1 : 1)))
})

test('Select-Object takes the first, the last or one property', () => {
  const all = out('Get-LocalUser')
  expect(out('Get-LocalUser | Select-Object -First 2')).toEqual(all.slice(0, 4))
  expect(out('Get-LocalUser | select -Last 1')).toEqual([...all.slice(0, 2), all.at(-1)!].map((l) => expect.stringContaining(l.split(/\s+/)[0])))
  expect(out('Get-LocalUser | Select-Object -ExpandProperty Name')[0]).toBe('Administrator')
})

test('Format-Table shows the columns it is given, and a comment is left alone', () => {
  expect(out('Get-LocalUser | Format-Table Name, Enabled')[0]).toMatch(/^Name\s+Enabled$/)
  expect(out('Get-LocalUser # who is here')).toEqual(out('Get-LocalUser'))
})

test('a pipe that cannot be followed is said', () => {
  expect(out('Get-SmbShareAccess -Name Projects | Format-List').at(-1)).toContain('changed nothing')
})
