/** The practice Windows Server's jobs, done by typing: two ways that work and one that does not, for each. */
import { expect, test } from '@playwright/test'
import { jobs, verdict } from '../src/winserver/jobs'
import { ou, policyFor } from '../src/winserver/model'
import { run, type Shell } from '../src/winserver/shell'

function type(id: string, lines: string[]) {
  const job = jobs.find((j) => j.id === id)!
  let shell: Shell = { server: job.start(), out: [], vars: {} }
  const out: string[] = []
  for (const line of lines) {
    shell = run(shell.server, line, shell.pending, shell.vars)
    out.push(...shell.out)
  }
  const failed = job.tasks.filter((t) => !t.ok(shell.server)).map((t) => t.name)
  return { server: shell.server, out: out.join('\n'), how: verdict(job, shell.server), failed }
}
/** Every line must be one the server understands. */
function solves(id: string, lines: string[]) {
  const result = type(id, lines)
  expect(result.out).not.toMatch(/(^|\n)([a-z]+-\w+|mkdir|icacls) : |not recognized|not simulated|does not simulate|Invalid parameter/i)
  expect(result.failed).toEqual([])
  expect(result.how).toBe('fixed')
}

test('every job starts unfinished', () => {
  for (const job of jobs) expect(verdict(job, job.start()), job.id).toBe('broken')
})

const password = '(ConvertTo-SecureString "Tulip-Harbour-42" -AsPlainText -Force)'
const staff = (dept: string) => `"OU=${dept},OU=Staff,DC=corp,DC=example"`

test('new starters: all at once', () => {
  solves('starters', [
    `New-ADUser -Name "Priya Shah" -SamAccountName priya.shah -Path ${staff('Accounts')} -AccountPassword ${password} -Enabled $true -ChangePasswordAtLogon $true`,
    `New-ADUser -Name "Tom Reid" -SamAccountName tom.reid -Path ${staff('Warehouse')} -AccountPassword ${password} -Enabled $true -ChangePasswordAtLogon $true`,
    'Add-ADGroupMember -Identity GG-Accounts -Members priya.shah',
    'Add-ADGroupMember GG-Warehouse tom.reid',
  ])
})

test('new starters: made bare, then finished, with passwords typed when asked', () => {
  solves('starters', [
    'New-ADUser "Priya Shah" -SamAccountName priya.shah', 'New-ADUser "Tom Reid" -SamAccountName tom.reid',
    'Set-ADAccountPassword priya.shah -Reset', 'Tulip-Harbour-42',
    '$pw = Read-Host -AsSecureString', 'Orchard-Lantern-7', 'Set-ADAccountPassword -Identity tom.reid -Reset -NewPassword $pw',
    'Enable-ADAccount priya.shah; Enable-ADAccount tom.reid',
    'Get-ADUser -Filter "Name -like \'*r*\'" -SearchBase "CN=Users,DC=corp,DC=example" | Where-Object { $_.SamAccountName -like "*.*" } | Set-ADUser -ChangePasswordAtLogon $true',
    'Get-ADUser priya.shah | Move-ADObject -TargetPath "OU=Accounts,OU=Staff,DC=corp,DC=example"',
    'Get-ADUser tom.reid | Move-ADObject -TargetPath "OU=Warehouse,OU=Staff,DC=corp,DC=example"',
    'Add-ADPrincipalGroupMembership priya.shah -MemberOf GG-Accounts', 'Add-ADPrincipalGroupMembership tom.reid -MemberOf GG-Warehouse',
  ])
})

test('new starters: a weak password and Domain Admins do not pass', () => {
  const result = type('starters', [
    `New-ADUser -Name "Priya Shah" -SamAccountName priya.shah -Path ${staff('Accounts')} -AccountPassword (ConvertTo-SecureString "welcome" -AsPlainText -Force) -Enabled $true`,
    'Add-ADGroupMember "Domain Admins" priya.shah',
  ])
  expect(result.out).toContain('password does not meet')
  expect(result.server.users.find((u) => u.sam === 'priya.shah')?.enabled).toBe(false)
  expect(result.how).toBe('broken')
})

const leave = 'Get-ADUser sam.ortiz | Move-ADObject -TargetPath "OU=Leavers,DC=corp,DC=example"'

test('leaver: restored by a filter and off-boarded group by group', () => {
  solves('leaver', [
    'Get-ADObject -Filter \'SamAccountName -eq "dana.wells"\' -IncludeDeletedObjects | Restore-ADObject',
    'Disable-ADAccount sam.ortiz',
    'Remove-ADGroupMember GG-Warehouse -Members sam.ortiz -Confirm:$false',
    'Remove-ADGroupMember GG-Stock-Managers sam.ortiz',
    leave,
  ])
})

test('leaver: restored by name and off-boarded in pipes', () => {
  solves('leaver', [
    '$gone = Get-ADObject -Filter "isDeleted -eq $true" -IncludeDeletedObjects', 'Restore-ADObject -Identity $gone.ObjectGUID',
    'Get-ADPrincipalGroupMembership sam.ortiz | Where-Object Name -ne "Domain Users" | ForEach-Object { Remove-ADGroupMember $_.Name -Members sam.ortiz -Confirm:$false }',
    'Set-ADUser sam.ortiz -Enabled $false', leave,
  ])
})

test('leaver: deleting Sam and remaking Dana does not pass', () => {
  const result = type('leaver', ['Remove-ADUser sam.ortiz -Confirm:$false', 'New-ADUser "Dana Wells" -SamAccountName dana.wells'])
  expect(result.how).toBe('broken')
  expect(result.failed).toContain('Sam’s account is kept, in the Leavers unit')
})

const groups = ['New-ADGroup DL-HR-Modify -GroupScope DomainLocal', 'Add-ADGroupMember DL-HR-Modify GG-HR', 'New-Item D:\\Shares\\HR -ItemType Directory']

test('HR share: inherited entries copied and trimmed', () => {
  solves('hr-share', [
    ...groups,
    'icacls D:\\Shares\\HR /inheritance:d', 'icacls D:\\Shares\\HR /remove Users', 'icacls D:\\Shares\\HR /grant "CORP\\DL-HR-Modify:(OI)(CI)M"',
    'New-SmbShare -Name HR -Path D:\\Shares\\HR -ChangeAccess CORP\\DL-HR-Modify -FullAccess Administrators',
  ])
})

test('HR share: inheritance removed, and a wide share that the folder holds', () => {
  solves('hr-share', [
    ...groups,
    'icacls D:\\Shares\\HR /inheritance:r /grant Administrators:(OI)(CI)F SYSTEM:(OI)(CI)F DL-HR-Modify:(OI)(CI)M',
    'New-SmbShare HR D:\\Shares\\HR', 'Grant-SmbShareAccess -Name HR -AccountName Everyone -AccessRight Full -Force',
  ])
})

test('HR share: leaving Users on the folder does not pass', () => {
  const result = type('hr-share', [...groups, 'icacls D:\\Shares\\HR /grant DL-HR-Modify:(OI)(CI)M', 'New-SmbShare -Name HR -Path D:\\Shares\\HR -ChangeAccess DL-HR-Modify'])
  expect(result.how).toBe('unsafe')
})

const options = 'Set-DhcpServerv4OptionValue -ScopeId 192.168.30.0 -Router 192.168.30.1 -DnsServer 192.168.10.10 -DnsDomain corp.example'
const reserve = 'Add-DhcpServerv4Reservation -ScopeId 192.168.30.0 -IPAddress 192.168.30.50 -ClientId 00-1A-4B-7F-22-09 -Name Printer2'

test('DHCP: a range with an exclusion', () => {
  solves('dhcp', [
    'Add-DhcpServerv4Scope -Name "Floor 2" -StartRange 192.168.30.50 -EndRange 192.168.30.199 -SubnetMask 255.255.255.0',
    'Add-DhcpServerv4ExclusionRange -ScopeId 192.168.30.0 -StartRange 192.168.30.50 -EndRange 192.168.30.109',
    options, reserve,
  ])
})

test('DHCP: a range widened afterwards, made inactive and then switched on', () => {
  solves('dhcp', [
    'Add-DhcpServerv4Scope -Name Floor2 -StartRange 192.168.30.110 -EndRange 192.168.30.199 -SubnetMask 255.255.255.0 -State InActive',
    'Set-DhcpServerv4Scope -ScopeId 192.168.30.0 -StartRange 192.168.30.50 -EndRange 192.168.30.199',
    'Add-DhcpServerv4ExclusionRange -ScopeId 192.168.30.0 -StartRange 192.168.30.51 -EndRange 192.168.30.109',
    'Set-DhcpServerv4OptionValue -ScopeId 192.168.30.0 -OptionId 3 -Value 192.168.30.1',
    'Set-DhcpServerv4OptionValue -ScopeId 192.168.30.0 -OptionId 6 -Value 192.168.10.10',
    'Set-DhcpServerv4OptionValue -ScopeId 192.168.30.0 -OptionId 15 -Value corp.example',
    reserve.replace('00-1A-4B-7F-22-09', '001a.4b7f.2209').replace('001a.4b7f.2209', '00:1A:4B:7F:22:09'),
    'Set-DhcpServerv4Scope -ScopeId 192.168.30.0 -State Active',
  ])
})

test('DHCP: handing out the door controllers’ addresses is unsafe', () => {
  const result = type('dhcp', ['Add-DhcpServerv4Scope -Name F2 -StartRange 192.168.30.50 -EndRange 192.168.30.199 -SubnetMask 255.255.255.0', options, reserve])
  expect(result.how).toBe('unsafe')
})

const oldRecord = 'Remove-DnsServerResourceRecord -ZoneName corp.example -Name intranet -RRType A -Force'
const alias = 'Add-DnsServerResourceRecordCName -ZoneName corp.example -Name www -HostNameAlias intranet.corp.example'

test('DNS: records replaced and the forwarder set', () => {
  solves('dns', [
    oldRecord, 'Add-DnsServerResourceRecordA -ZoneName corp.example -Name intranet -IPv4Address 192.168.10.25 -CreatePtr', alias,
    'Set-DnsServerForwarder -IPAddress 192.168.10.1',
  ])
})

test('DNS: the general cmdlet, a reverse record by hand, and a second forwarder', () => {
  solves('dns', [
    'Get-DnsServerResourceRecord -ZoneName corp.example -Name intranet | Remove-DnsServerResourceRecord -ZoneName corp.example -Force',
    'Add-DnsServerResourceRecord -ZoneName corp.example -A -Name intranet -IPv4Address 192.168.10.25',
    'Add-DnsServerResourceRecordPtr -ZoneName 10.168.192.in-addr.arpa -Name 25 -PtrDomainName intranet.corp.example',
    alias, 'Add-DnsServerForwarder -IPAddress 192.168.10.1', 'Resolve-DnsName www.corp.example',
  ])
})

test('DNS: a second address beside the old one does not pass', () => {
  const result = type('dns', ['Add-DnsServerResourceRecordA -ZoneName corp.example -Name intranet -IPv4Address 192.168.10.25 -CreatePtr', alias, 'Set-DnsServerForwarder 192.168.10.1'])
  expect(result.how).toBe('broken')
})

const lockout = 'Set-ADDefaultDomainPasswordPolicy -Identity corp.example -LockoutThreshold 5 -LockoutDuration 00:15:00 -LockoutObservationWindow 00:15:00'
const lockKey = 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System'
const updateKey = 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU'
const updates = (gpo: string) => [['NoAutoUpdate', 0], ['AUOptions', 4], ['ScheduledInstallDay', 0], ['ScheduledInstallTime', 3]]
  .map(([name, value]) => `Set-GPRegistryValue -Name "${gpo}" -Key "${updateKey}" -ValueName ${name} -Type DWord -Value ${value}`)
const servers = '"OU=Servers,DC=corp,DC=example"', desks = '"OU=Workstations,DC=corp,DC=example"'

test('policy: two GPOs, each linked to its unit', () => {
  solves('policy', [
    lockout,
    'New-GPO -Name "Screen lock"', `Set-GPRegistryValue -Name "Screen lock" -Key "${lockKey}" -ValueName InactivityTimeoutSecs -Type DWord -Value 600`, `New-GPLink -Name "Screen lock" -Target ${desks}`,
    'New-GPO -Name "Server updates"', ...updates('Server updates'), `New-GPLink -Name "Server updates" -Target ${servers}`,
  ])
})

test('policy: made and linked in one pipe, with the lock set for the whole domain', () => {
  solves('policy', [
    'Get-ADDomain | Set-ADDefaultDomainPasswordPolicy -LockoutThreshold 5 -LockoutObservationWindow 0.00:15:00 -LockoutDuration 0.00:15:00',
    'New-GPO Lock | New-GPLink -Target "DC=corp,DC=example"', `Set-GPRegistryValue -Name Lock -Key ${lockKey} -ValueName InactivityTimeoutSecs -Type DWord -Value 600`,
    'New-GPO Updates', `New-GPLink Updates -Target ${servers}`, ...updates('Updates'),
  ])
})

test('policy: the update timetable for the whole domain is unsafe', () => {
  const result = type('policy', [
    lockout, 'New-GPO All', `New-GPLink All -Target "DC=corp,DC=example"`, `Set-GPRegistryValue -Name All -Key ${lockKey} -ValueName InactivityTimeoutSecs -Type DWord -Value 600`, ...updates('All'),
  ])
  expect(result.how).toBe('unsafe')
})

const install = 'Install-WindowsFeature Windows-Server-Backup'

test('backup: files by path, then the saved policy run', () => {
  solves('backup', [
    install, '$p = New-WBPolicy', 'Add-WBSystemState -Policy $p', '$f = New-WBFileSpec -FileSpec D:\\Shares', 'Add-WBFileSpec -Policy $p -FileSpec $f',
    '$t = New-WBBackupTarget -VolumePath E:', 'Add-WBBackupTarget -Policy $p -Target $t', 'Set-WBSchedule -Policy $p -Schedule 23:00',
    'Set-WBPolicy -Policy $p -Force', 'Start-WBBackup -Policy (Get-WBPolicy)', 'Get-WBSummary',
  ])
})

test('backup: the whole data volume with bare metal recovery', () => {
  solves('backup', [
    'Add-WindowsFeature -Name Windows-Server-Backup -IncludeManagementTools', '$policy=New-WBPolicy', 'Add-WBBareMetalRecovery $policy',
    'Add-WBVolume -Policy $policy -Volume (Get-WBVolume -VolumePath D:)', 'Add-WBBackupTarget -Policy $policy -Target (New-WBBackupTarget -VolumePath "E:")',
    'Set-WBSchedule $policy 23:00', 'Start-WBBackup -Policy $policy', 'Set-WBPolicy $policy',
  ])
})

test('backup: a schedule with no files and no run does not pass', () => {
  const result = type('backup', [install, '$p = New-WBPolicy', 'Add-WBSystemState -Policy $p', 'Add-WBBackupTarget -Policy $p -Target (New-WBBackupTarget -VolumePath E:)', 'Set-WBSchedule -Policy $p -Schedule 23:00', 'Set-WBPolicy -Policy $p'])
  expect(result.how).toBe('broken')
})

test('-WhatIf changes nothing, and unknown commands say so', () => {
  const result = type('leaver', ['Remove-ADUser sam.ortiz -WhatIf', 'Get-Mailbox', 'Get-ADUser -Identity nobody'])
  expect(result.server.users.some((u) => u.sam === 'sam.ortiz')).toBe(true)
  expect(result.out).toContain('What if')
  expect(result.out).toContain('not recognized')
  expect(result.out).toContain('Cannot find an object')
})

test('values can be kept in variables and put into text', () => {
  const result = type('starters', ["$first = 'Ana'", "$sam = 'ana.li'", '$unit = "OU=Staff,DC=corp,DC=example"',
    'New-ADUser -Name "$first Li" -SamAccountName $sam -UserPrincipalName "$sam@corp.example" -Path $unit',
    "Get-ADUser -Filter \"SamAccountName -eq '$sam'\" -Properties UserPrincipalName | ForEach-Object { Write-Output \"$($_.Name): $($_.UserPrincipalName)\" }", '$none = Get-Mailbox'])
  expect(result.server.users.find((u) => u.sam === 'ana.li')).toMatchObject({ name: 'Ana Li', upn: 'ana.li@corp.example', ou: 'OU=Staff,DC=corp,DC=example' })
  expect(result.out).toContain('Ana Li: ana.li@corp.example')
  expect(result.out).toContain("The term 'Get-Mailbox'")
})

test('an Active Directory filter joins with -and before -or, and takes brackets', () => {
  const names = (filter: string) => type('starters', [`Get-ADUser -Filter "${filter}" | Select-Object -ExpandProperty SamAccountName`]).out.trim().split('\n').sort()
  expect(names("Name -like 'Nina*' -or Name -like 'Omar*' -and Enabled -eq 'False'")).toEqual(['nina.cole'])
  expect(names("(Name -like 'Nina*' -or Name -like 'Omar*') -and Enabled -eq 'True'")).toEqual(['nina.cole', 'omar.haddad'])
})

test('a password is not kept in what is saved', () => {
  const result = type('starters', ['New-ADUser a.b -AccountPassword (ConvertTo-SecureString "Tulip-Harbour-42" -AsPlainText -Force)'])
  expect(JSON.stringify(result.server)).not.toContain('Tulip-Harbour')
})

test('words without a parameter name follow the positions on Learn', () => {
  const result = type('policy', ['New-GPO All', 'New-GPLink All "DC=corp,DC=example"'])
  expect(result.out).toContain('A positional parameter cannot be found')
  expect(result.server.gpos.All.links).toEqual([])
})

test('the usual output has the columns Learn shows', () => {
  expect(type('hr-share', ['New-Item D:\\Shares\\HR -ItemType Directory']).out).toMatch(/Directory: D:\\Shares\s+Mode +LastWriteTime +Length +Name/)
  expect(type('hr-share', ['Get-SmbShare']).out).toMatch(/Name +ScopeName +Path +Description/)
  expect(type('starters', ['Get-ADGroup GG-Accounts']).out).toMatch(/ObjectGUID +: [0-9a-f]{8}-[0-9a-f]{4}-[\s\S]*SID +: S-1-5-21-/)
})

test('DHCP: a reservation outside the scope’s range is refused', () => {
  const result = type('dhcp', ['Add-DhcpServerv4Scope -Name F2 -StartRange 192.168.30.110 -EndRange 192.168.30.199 -SubnetMask 255.255.255.0', reserve])
  expect(result.out).toContain('outside the range')
  expect(result.server.scopes.find((s) => s.id === '192.168.30.0')?.reservations).toEqual([])
})

test('two GPOs on one unit: the link made first wins, and inheritance lists every level', () => {
  const inner = '"OU=HR,OU=Staff,DC=corp,DC=example"', outer = '"OU=Staff,DC=corp,DC=example"'
  const put = (gpo: string, value: number) => `Set-GPRegistryValue -Name ${gpo} -Key ${lockKey} -ValueName InactivityTimeoutSecs -Type DWord -Value ${value}`
  // The newer GPO is linked first, so that neither the order of making nor of naming decides it.
  const result = type('policy', ['New-GPO Older', 'New-GPO Newer', put('Older', 900), put('Newer', 600), `New-GPLink Newer -Target ${desks}`, `New-GPLink Older -Target ${desks}`])
  expect(policyFor(result.server, ou('Workstations')).map((v) => v.value)).toEqual(['600'])
  const levels = type('policy', ['New-GPO Middle', 'New-GPO Low', `New-GPLink Middle -Target ${outer}`, `New-GPLink Low -Target ${inner}`, `(Get-GPInheritance -Target ${inner}).InheritedGpoLinks`])
  expect(levels.out).toMatch(/Low[\s\S]*Middle[\s\S]*Default Domain Policy/)
})

test('New-ADUser fills in no user principal name of its own', () => {
  const result = type('starters', ['New-ADUser a.b', 'New-ADUser c.d -UserPrincipalName c.d@corp.example'])
  expect(result.server.users.find((u) => u.sam === 'a.b')?.upn).toBeUndefined()
  expect(result.server.users.find((u) => u.sam === 'c.d')?.upn).toBe('c.d@corp.example')
})

test('HR share: Domain Admins with full control is a valid way', () => {
  solves('hr-share', [
    ...groups,
    'icacls D:\\Shares\\HR /inheritance:r /grant "CORP\\Domain Admins:(OI)(CI)F" SYSTEM:(OI)(CI)F DL-HR-Modify:(OI)(CI)M',
    'New-SmbShare -Name HR -Path D:\\Shares\\HR -ChangeAccess DL-HR-Modify',
  ])
})

test('a password as long as the domain’s minimum is taken', () => {
  const result = type('starters', ['New-ADUser a.b -AccountPassword (ConvertTo-SecureString "Tulip42" -AsPlainText -Force) -Enabled $true'])
  expect(result.server.minPasswordLength).toBe(7)
  expect(result.server.users.find((u) => u.sam === 'a.b')?.enabled).toBe(true)
})

test('a number stored as text does not count as a policy setting', () => {
  const result = type('policy', ['New-GPO Lock', `Set-GPRegistryValue -Name Lock -Key ${lockKey} -ValueName InactivityTimeoutSecs -Type String -Value 600`, `New-GPLink Lock -Target ${desks}`])
  expect(result.failed).toContain('Workstations lock after 10 minutes')
})

test('the Domain Controllers unit is listed and takes a link', () => {
  const result = type('policy', ['Get-ADOrganizationalUnit -Filter *', 'New-GPO Dc', 'New-GPLink Dc -Target "OU=Domain Controllers,DC=corp,DC=example"'])
  expect(result.out).toContain('Domain Controllers')
  expect(result.server.gpos.Dc.links).toEqual(['OU=Domain Controllers,DC=corp,DC=example'])
})

test('HR share: an entry for the folder alone does not reach the files inside', () => {
  const lines = (entry: string) => [
    ...groups,
    `icacls D:\\Shares\\HR /inheritance:r /grant ${entry} "Administrators:(OI)(CI)F"`,
    'New-SmbShare HR D:\\Shares\\HR -ChangeAccess DL-HR-Modify',
  ]
  const alone = type('hr-share', [...lines('DL-HR-Modify:M'), 'icacls D:\\Shares\\HR'])
  expect(alone.failed).toEqual(['What is put in the folder can be changed too'])
  expect(alone.out).toContain('CORP\\DL-HR-Modify:(M)')
  // Granting it again, passed on this time, is enough.
  solves('hr-share', [...lines('DL-HR-Modify:M'), 'icacls D:\\Shares\\HR /grant DL-HR-Modify:(OI)(CI)M'])
})

test('DHCP: options for the whole server reach a scope with none of its own', () => {
  const lines = [
    'Add-DhcpServerv4Scope 192.168.30.50 192.168.30.199 255.255.255.0 "Floor 2"', 'Add-DhcpServerv4ExclusionRange 192.168.30.0 192.168.30.51 192.168.30.109',
    'Set-DhcpServerv4OptionValue -DnsServer 192.168.10.10 -DnsDomain corp.example', 'Set-DhcpServerv4OptionValue -ScopeId 192.168.30.0 -Router 192.168.30.1', reserve,
  ]
  solves('dhcp', lines)
  expect(type('dhcp', [...lines, 'Get-DhcpServerv4OptionValue']).out).toMatch(/DNS Servers +192\.168\.10\.10/)
  expect(type('dhcp', [...lines, 'Get-DhcpServerv4ExclusionRange']).out).toContain('192.168.30.109')
  expect(type('dhcp', [...lines, 'Get-DhcpServerv4Scope | Get-DhcpServerv4ExclusionRange']).out).toContain('192.168.30.109')
})

test('an alias is answered with the address behind it', () => {
  const { out } = type('dns', ['Add-DnsServerResourceRecordCName corp.example www app01.corp.example', 'Resolve-DnsName www'])
  expect(out).toMatch(/www\.corp\.example +CNAME +\d+ +Answer +app01\.corp\.example/)
  // Windows shows an address that follows an alias as a list, under the alias's table.
  expect(out).toMatch(/Name +: app01\.corp\.example\nQueryType +: A\nTTL +: \d+\nSection +: Answer\nIP4Address +: 192\.168\.10\.20/)
})

test('changing an object by hand says that it is not simulated', () => {
  const { out } = type('dns', ['$old = Get-DnsServerForwarder', '$new = $old.Clone()', '$old.IPAddress = "192.168.10.1"'])
  expect(out.match(/does not simulate/g)).toHaveLength(2)
})

test('backup: files from a pipe and the time as 11:00 PM', () => {
  solves('backup', [
    'Install-WindowsFeature Windows-Server-Backup', '$p = New-WBPolicy', '$p | Add-WBSystemState', 'New-WBFileSpec D:\\Shares | Add-WBFileSpec -Policy $p',
    'Add-WBBackupTarget $p (New-WBBackupTarget -VolumePath E:)', 'Set-WBSchedule $p "11:00 PM"', 'Set-WBPolicy $p', 'Start-WBBackup $p',
  ])
  expect(type('backup', ['Install-WindowsFeature Windows-Server-Backup', '$p = New-WBPolicy', 'Set-WBSchedule $p "13:00 PM"']).out).toContain('is not a time of day')
})

test('policy: the lockout times as New-TimeSpan makes them', () => {
  const quarter = '(New-TimeSpan -Minutes 15)'
  const { server } = type('policy', [`Set-ADDefaultDomainPasswordPolicy corp.example -LockoutThreshold 5 -LockoutDuration ${quarter} -LockoutObservationWindow ${quarter}`])
  expect(server.lockout).toEqual({ threshold: 5, duration: 15, window: 15 })
})

test('a deleted account is found by its display name and remembers its unit', () => {
  const find = 'Get-ADObject -Filter \'DisplayName -eq "Dana Wells"\' -IncludeDeletedObjects'
  expect(type('leaver', [`${find} -Properties LastKnownParent`]).out).toContain('OU=Accounts,OU=Staff')
  expect(type('leaver', [`${find} | Restore-ADObject`]).server.deleted).toEqual([])
})

test('policy: a number counts however it is written, and only a number is taken', () => {
  const put = (name: string, value: string) => `Set-GPRegistryValue -Name Upd -Key ${updateKey} -ValueName ${name} -Type DWord -Value ${value}`
  const { server, out } = type('policy', ['New-GPO Upd', put('ScheduledInstallTime', '03'), put('AUOptions', '0x4'), put('ScheduledInstallDay', 'daily')])
  expect(server.gpos.Upd.values.map((v) => v.value)).toEqual(['3', '4'])
  expect(out).toContain("Cannot store 'daily' as a number")
})

test('text in quotes can start a pipe, and a table of parameters says it is not simulated', () => {
  solves('starters', [
    'Import-Module ActiveDirectory', '$pw = "Tulip-Harbour-42" | ConvertTo-SecureString -AsPlainText -Force',
    `New-ADUser "Priya Shah" -SamAccountName priya.shah -Path ${staff('Accounts')} -AccountPassword $pw -Enabled 1 -ChangePasswordAtLogon 1`,
    `New-ADUser "Tom Reid" -SamAccountName tom.reid -Path ${staff('Warehouse')} -AccountPassword $pw -Enabled 1 -ChangePasswordAtLogon 1`,
    'Get-ADGroup GG-Accounts | Add-ADGroupMember -Members priya.shah', 'Add-ADGroupMember GG-Warehouse tom.reid',
  ])
  expect(type('policy', ['$au = @{ Name = "Upd" }', 'New-GPO @au']).out.match(/table of parameters/g)).toHaveLength(2)
})

// The four jobs that start broken: two ways that work for each, and a shortcut that must not pass.
const stock = 'New-NetFirewallRule -DisplayName "Stock for app01" -Direction Inbound -Protocol TCP -LocalPort 8443 -Action Allow'

test('sign in: one command at a time, or through Set-ADUser', () => {
  solves('sign-in', ['Get-ADUser marek.nowak -Properties *', 'Unlock-ADAccount marek.nowak', 'Enable-ADAccount marek.nowak', 'Add-ADGroupMember GG-HR marek.nowak'])
  solves('sign-in', ['Set-ADUser marek.nowak -Enabled $true', 'Unlock-ADAccount -Identity marek.nowak', 'Add-ADPrincipalGroupMembership marek.nowak -MemberOf GG-HR'])
})
test('sign in: opening the intern’s account too is unsafe', () => {
  expect(type('sign-in', ['Unlock-ADAccount marek.nowak', 'Enable-ADAccount marek.nowak', 'Enable-ADAccount sara.lind', 'Add-ADGroupMember GG-HR marek.nowak']).how).toBe('unsafe')
})

test('cannot save: both lists, or a wide share with a narrow folder', () => {
  solves('cannot-save', ['Get-SmbShareAccess Accounts', 'icacls D:\\Shares\\Accounts', 'Grant-SmbShareAccess Accounts -AccountName DL-Accounts-Modify -AccessRight Change -Force',
    'icacls D:\\Shares\\Accounts /grant "DL-Accounts-Modify:(OI)(CI)M"'])
  solves('cannot-save', ['Grant-SmbShareAccess Accounts -AccountName "Authenticated Users" -AccessRight Full -Force', 'icacls D:\\Shares\\Accounts /grant "DL-Accounts-Modify:(OI)(CI)M"'])
})
test('cannot save: one list is not enough, and everyone is too many', () => {
  expect(type('cannot-save', ['Grant-SmbShareAccess Accounts -AccountName DL-Accounts-Modify -AccessRight Change -Force']).how).toBe('broken')
  expect(type('cannot-save', ['Grant-SmbShareAccess Accounts -AccountName Everyone -AccessRight Full -Force', 'icacls D:\\Shares\\Accounts /grant "Everyone:(OI)(CI)M"']).how).toBe('unsafe')
})

test('time service: two commands or one', () => {
  solves('time', ['Get-Service -DisplayName "Windows Time"', 'Set-Service W32Time -StartupType Automatic', 'Start-Service W32Time'])
  solves('time', ['Get-Service w32time | Set-Service -StartupType Automatic', 'Restart-Service w32time'])
  expect(type('time', ['Set-Service W32Time -StartupType Manual', 'Start-Service W32Time']).how).toBe('broken')
})

test('firewall: one address, with the old rule left off', () => {
  solves('firewall', ['Get-NetFirewallRule -DisplayName "Stock*" | Get-NetFirewallPortFilter', `${stock} -RemoteAddress 192.168.10.20`])
  solves('firewall', [`${stock} -RemoteAddress 192.168.10.20/32 -Profile Domain`])
})
test('firewall: switching the old rule on, or blocking everyone, does not pass', () => {
  expect(type('firewall', ['Enable-NetFirewallRule -DisplayName "Stock program (test)"']).how).toBe('unsafe')
  expect(type('firewall', [`${stock} -RemoteAddress 192.168.10.20`, 'New-NetFirewallRule -DisplayName block -Direction Inbound -Protocol TCP -LocalPort 8443 -Action Block']).how).toBe('broken')
})

test('firewall: the old rule narrowed, then switched on', () => {
  solves('firewall', ['Set-NetFirewallRule -DisplayName "Stock program (test)" -RemoteAddress 192.168.10.20', 'Enable-NetFirewallRule -DisplayName "Stock program (test)"'])
  expect(type('firewall', [`${stock} -RemoteAddress 192.168.10.20`, 'Get-NetFirewallRule -DisplayName "Stock for app01" | Get-NetFirewallAddressFilter']).out).toContain('192.168.10.20')
})
test('time service: -Status starts it in the same command', () => {
  solves('time', ['Set-Service W32Time -StartupType Automatic -Status Running'])
})

test('Windows variables are filled in inside quoted text', () => {
  expect(type('starters', ['Write-Output "$env:TEMP and $HOME, $env:username"']).out).toContain('C:\\Users\\Administrator\\AppData\\Local\\Temp and C:\\Users\\Administrator, Administrator')
})

test('a variable in single quotes stays as written', () => {
  const out = type('starters', [
    "Write-Output '$env:TEMP'", "$who = 'Priya'", "'$who'", "Write-Output ('$who', 'x')", 'Write-Output "$who"', "Get-ADUser -Filter 'Name -eq $who'",
  ]).out.split('\n')
  expect(out).toEqual(expect.arrayContaining(['$env:TEMP', '$who', 'Priya']))
  expect(out.join('\n')).not.toMatch(/\u0002|AppData/)
})
