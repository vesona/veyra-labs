/**
 * The Windows lessons with a practice server: every command an example shows and every goal's one way is typed into a
 * fresh server, in the lesson's order, and must print what the lesson says it prints. WRITE=1 writes the outputs into
 * the lessons, to be read through before they are committed.
 */
import { expect, test } from '@playwright/test'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { company } from '../src/winserver/model'
import { ownComputer } from '../src/winserver/pc'
import { withIis } from '../src/winserver/web'
import { run, type Shell } from '../src/winserver/shell'

const folder = '../src/VeyraLabs.Api/Learning/Content'
type Typed = { type?: string; command?: string; output?: string | null }
type Lesson = { practiceServer?: boolean; practicePc?: boolean; parts: { steps?: Typed[]; goals?: Typed[] }[] }

const lessons = readdirSync(folder).filter((f) => f.startsWith('windows-') && f.endsWith('.lesson.json'))
  .map((file) => ({ file, lesson: JSON.parse(readFileSync(`${folder}/${file}`, 'utf8')) as Lesson }))
  .filter(({ lesson }) => lesson.practiceServer)

test('there are lessons with a practice server', () => expect(lessons.length).toBeGreaterThan(0))

test('a service stops only with -Force while others need it, and a disabled one does not start', () => {
  let shell: Shell = { server: company(), out: [], vars: {} }
  const said = (line: string) => { shell = run(shell.server, line, undefined, shell.vars); return shell.out.join('\n') }
  expect(said('Stop-Service LanmanServer')).toContain('has dependent services')
  said('Stop-Service LanmanServer -Force')
  expect(said('Get-Service LanmanServer, Netlogon')).not.toContain('Running')
  said('Set-Service Spooler -StartupType Disabled; Stop-Service Spooler')
  expect(said('Start-Service Spooler')).toContain('cannot be started')
  said('Restart-Service W32Time -WhatIf; Stop-Service W32Time -WhatIf')
  expect(said('Get-Service W32Time')).toContain('Running')
})

for (const { file, lesson } of lessons) {
  test(file, () => {
    let shell: Shell = { server: lesson.practicePc ? ownComputer() : file === 'windows-web.lesson.json' ? withIis() : company(), out: [], vars: {} }
    let written = readFileSync(`${folder}/${file}`, 'utf8')
    for (const item of lesson.parts.flatMap((p) => [...(p.steps ?? []), ...(p.goals ?? [])])) {
      const typed = item.type ?? item.command
      if (!typed) continue
      const out: string[] = []
      for (const line of typed.split('\n')) {
        shell = run(shell.server, line, shell.pending, shell.vars)
        out.push(...shell.out)
      }
      const printed = out.join('\n').replace(/^\n+|\n+$/g, '')
      // A search of the logs that finds nothing says so in red, and a lesson may ask for one. A lesson about errors asks for a file that is not there.
      expect(printed.replace(/Get-WinEvent : No events were found that match the specified selection criteria\./g, '').replace(/(Get-Content|Get-ChildItem) : Cannot find path '[^']+' because it does not exist\./g, ''), typed).not.toMatch(/(^|\n)([A-Za-z]+-[A-Za-z0-9]+|icacls|klist|whoami) : |not recognized|not simulated|does not simulate|simulates only|not one of the commands|does not list/)
      if (!process.env.WRITE) { expect(printed, typed).toBe(item.output ?? ''); continue }
      if (printed === item.output) continue
      // Only the output changes; the rest of the file stays as it was written by hand.
      const key = `"${item.type ? 'type' : 'command'}": ${JSON.stringify(typed)}`
      const at = written.indexOf(key)
      expect(at, typed).toBeGreaterThan(-1)
      const after = written.slice(at + key.length), had = /^(,\s*)"output": "(?:[^"\\]|\\.)*"/.exec(after)
      if (!had && item.output !== undefined && item.output !== null) {
        // The output stands further down in the item.
        const old = `"output": ${JSON.stringify(item.output)}`, from = written.indexOf(old, at)
        expect(from, typed).toBeGreaterThan(-1)
        written = written.slice(0, from) + `"output": ${JSON.stringify(printed)}` + written.slice(from + old.length)
        continue
      }
      written = written.slice(0, at + key.length) + (had ? `${had[1]}"output": ${JSON.stringify(printed)}${after.slice(had[0].length)}` : `, "output": ${JSON.stringify(printed)}${after}`)
    }
    if (process.env.WRITE) writeFileSync(`${folder}/${file}`, written)
  })
}

test('a port that does not answer is reported, and a switched rule stays switched', () => {
  let shell: Shell = { server: company(), out: [], vars: {} }
  const said = (line: string) => { shell = run(shell.server, line, undefined, shell.vars); return shell.out.join('\n') }
  expect(said('Test-NetConnection app01 -Port 80')).toMatch(/TCP connect to \(192\.168\.10\.20 : 80\) failed[\s\S]*TcpTestSucceeded +: False/)
  expect(said('ping 10.9.9.9')).toContain('Lost = 4 (100% loss)')
  said("Disable-NetFirewallRule -DisplayName '*Remote Desktop*' -WhatIf")
  expect(said("Get-NetFirewallRule -DisplayName '*Remote Desktop*' -Enabled True | Format-Table DisplayName")).toContain('User Mode')
  said("Disable-NetFirewallRule -DisplayName '*Remote Desktop*'")
  expect(said("Get-NetFirewallRule -DisplayName '*Remote Desktop*' -Enabled True")).not.toContain('User Mode')
  expect(said("Get-NetFirewallRule -DisplayName 'No Such Rule'")).toContain('No MSFT_NetFirewallRule objects found')
})

test('a deleted file is gone, a preview deletes nothing, and a disabled task does not start', () => {
  let shell: Shell = { server: company(), out: [], vars: {} }
  const said = (line: string) => { shell = run(shell.server, line, undefined, shell.vars); return shell.out.join('\n') }
  said('Remove-Item $env:TEMP\\* -WhatIf')
  expect(said('Get-ChildItem $env:TEMP -File')).toContain('upload-01.tmp')
  said('Get-ChildItem $env:TEMP -Filter *.tmp | Remove-Item')
  expect(said('Get-ChildItem $env:TEMP -File')).not.toContain('.tmp')
  expect(said('Get-ChildItem $env:TEMP -File')).toContain('install.log')
  said("Disable-ScheduledTask -TaskName 'Nightly report'")
  expect(said("Start-ScheduledTask -TaskName 'Nightly report'")).toContain('disabled')
  expect(said('Get-ScheduledTaskInfo -TaskName ScheduledDefrag')).toContain('cannot find')
})

test('the practice PC runs variations of its own, and says what it cannot do', () => {
  let shell: Shell = { server: ownComputer(), out: [], vars: {} }
  const said = (line: string) => { shell = run(shell.server, line, undefined, shell.vars); return shell.out.join('\n') }
  said("cd Documents; Set-Content a.txt 'one','two'; Add-Content a.txt three; cp a.txt b.txt; ren b.txt c.txt")
  expect(said('(Get-Content c.txt).Count')).toBe('3')
  expect(said('1..3 | % { $_ * 2 }')).toBe('2\n4\n6')
  expect(said('$n = 5; $n += 2; if ($n -gt 10) { "big" } elseif ($n -eq 7) { "seven" } else { "small" }')).toBe('seven')
  expect(said('Get-ChildItem | Where-Object { $_.Name -like "c*" } | ForEach-Object Name')).toBe('c.txt')
  expect(said('try { Get-Item nope -ErrorAction Stop } catch { "caught" } finally { "done" }')).toBe('caught\ndone')
  expect(said('try { Get-Item nope; "went on" } catch { "caught" }')).toContain('went on')
  said('Remove-Item a.txt -WhatIf')
  expect(said('Test-Path a.txt')).toBe('True')
  expect(said('Remove-Item ..\\Documents')).toContain('Recurse')
  expect(said('function f {}')).toContain('does not simulate')
  expect(said('Select-String one a.txt')).toContain('not one of the commands on this practice PC')
})

test('an account is named by its sign-in name, and a profile folder by its variable', () => {
  let shell: Shell = { server: company(), out: [], vars: {} }
  const said = (line: string) => { shell = run(shell.server, line, undefined, shell.vars); return shell.out.join('\n') }
  expect(said("Get-ADUser 'Nina Cole'")).toContain('Cannot find an object')
  expect(said('Get-ADUser -Filter * | Select-Object -Skip 1 -First 1 Name')).toContain('Nina Cole')
  expect(said('Get-ADUser -Filter "Name -eq \'Nina Cole\'" | Disable-ADAccount; Get-ADUser -Filter "Name -eq \'Nina Cole\'" | Select-Object Enabled')).toContain('False')
  expect(said('Get-ChildItem $env:USERPROFILE')).not.toContain('Cannot find')
})
