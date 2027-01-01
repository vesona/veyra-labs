/**
 * The jobs on the practice server. Each starts from the company in working order with a few things changed, and is
 * graded on the state it is left in, so any way of getting there passes. A `safety` check is one that a shortcut fails.
 */
import { DOMAIN, PASSED_ON, ROOT, access, company, findGroup, findUser, folderAcl, group, leasable, memberOf, num, optionsOf, ou, person, policyFor, reachOf, type Server } from './model'
import { resolve } from './network'
import { firewallRules } from './reach'

export type Task = { name: string; ok: (s: Server) => boolean; why: string; safety?: boolean }
export type Job = {
  id: string
  title: string
  about: string
  /** The request, as it reached you. Each line is a paragraph. */
  ticket: string[]
  /** Commands worth reading about with man. */
  reading: string[]
  hints: string[]
  start: () => Server
  tasks: Task[]
}

const task = (name: string, ok: Task['ok'], why: string, safety?: boolean): Task => ({ name, ok, why, safety })
const admins = (s: Server) => findGroup(s, 'Domain Admins')!.members
const noNewAdmins = task('Nobody new is a domain administrator', (s) => admins(s).every((m) => m === 'administrator'), 'Somebody who does not look after the domain is now in Domain Admins and can change every account and computer.', true)

const starter = (sam: string, dept: string): Task[] => {
  const user = (s: Server) => s.users.find((u) => u.sam.toLowerCase() === sam)
  const first = sam.split('.')[0]
  const name = first[0].toUpperCase() + first.slice(1)
  return [
    task(`${name} has an account named ${sam}, in the ${dept} unit`, (s) => user(s)?.ou === ou(dept, 'Staff'), `There is no account ${sam} in OU=${dept},OU=Staff. The unit decides which policies reach the person.`),
    task(`${name} can sign in`, (s) => !!user(s)?.enabled && user(s)?.password === 'strong', 'The account is missing, disabled, or has no password that meets the domain’s rules.'),
    task(`${name} is in GG-${dept}`, (s) => memberOf(s, sam, `GG-${dept}`), `The account is not in the ${dept} team’s group, so it cannot reach what the team uses.`),
    task(`${name} must choose a new password at first sign-in`, (s) => !!user(s)?.mustChange, 'You know the temporary password. Until it is changed, you can sign in as this person.', true),
  ]
}

const starters: Job = {
  id: 'starters',
  title: 'Two people start on Monday',
  about: 'Make domain accounts the way the company does it.',
  ticket: [
    'From HR: Priya Shah joins Accounts and Tom Reid joins the Warehouse on Monday.',
    'Company rules: the user name is first.last. The account goes in the department’s unit under Staff, and in the department’s group (GG- and the department’s name).',
    'Give each a temporary password that meets the domain’s rules, to be changed at first sign-in.',
  ],
  reading: ['Get-ADOrganizationalUnit', 'New-ADUser', 'Add-ADGroupMember'],
  hints: [
    'Look at how somebody already in the department is set up: their unit and their groups.',
    'An account is only enabled when it was given a password the domain accepts.',
    'New-ADUser takes the unit (-Path), the password, -Enabled and -ChangePasswordAtLogon in one go. Groups are separate: Add-ADGroupMember.',
  ],
  start: company,
  tasks: [...starter('priya.shah', 'Accounts'), ...starter('tom.reid', 'Warehouse'), noNewAdmins],
}

const dana = 'u-dana.wells'
const cleanup: Job = {
  id: 'leaver',
  title: 'The wrong account was deleted',
  about: 'Undo a mistake, then take a leaver’s access away properly.',
  ticket: [
    'On Friday Sam Ortiz left the company. Whoever handled it deleted the account of Dana Wells, who still works here, and left Sam’s alone.',
    'Dana must have the same account back, with everything it had. A new account with the same name is not the same: files and permissions would not recognise it.',
    'For Sam, the company keeps the account for 90 days: disabled, out of every group except Domain Users, and moved to the Leavers unit.',
  ],
  reading: ['Get-ADObject', 'Restore-ADObject', 'Disable-ADAccount', 'Get-ADPrincipalGroupMembership', 'Move-ADObject'],
  hints: [
    'The domain has the Recycle Bin switched on. Deleted objects can still be found.',
    'Ask Get-ADObject to include deleted objects. What it finds can be piped on.',
    'Move-ADObject takes a distinguished name, or an object from a pipe. Get-ADUser can hand it one.',
  ],
  start: () => {
    const s = company()
    s.users.push(person('sam.ortiz', 'Sam Ortiz', ou('Warehouse', 'Staff'), { department: 'Warehouse' }))
    s.groups.push(group('GG-Stock-Managers', 'Global', ['sam.ortiz']))
    for (const g of ['Domain Users', 'GG-Warehouse']) findGroup(s, g)!.members.push('sam.ortiz')
    s.deleted.push({ user: person('dana.wells', 'Dana Wells', ou('Accounts', 'Staff'), { department: 'Accounts', title: 'Payroll' }), groups: ['Domain Users', 'GG-Accounts'] })
    return s
  },
  tasks: [
    task('Dana’s own account is back', (s) => s.users.some((u) => u.id === dana), 'The account Dana had is still deleted. A new one with the same name has a different identity.'),
    task('Dana has the groups and unit from before', (s) => { const u = s.users.find((x) => x.id === dana); return !!u && u.enabled && u.ou === ou('Accounts', 'Staff') && memberOf(s, u.sam, 'GG-Accounts') }, 'Dana’s account is not where it was, or is not in the groups it had.'),
    task('Sam cannot sign in', (s) => findUser(s, 'sam.ortiz')?.enabled === false, 'Sam has left and the account still works, or it has been deleted.'),
    task('Sam’s account is kept, in the Leavers unit', (s) => findUser(s, 'sam.ortiz')?.ou === ou('Leavers'), 'The company keeps a leaver’s account for 90 days, in the Leavers unit.', true),
    task('Sam is in no group but Domain Users', (s) => !!findUser(s, 'sam.ortiz') && s.groups.every((g) => g.name === 'Domain Users' || !g.members.includes('sam.ortiz')), 'The old memberships are still there. If the account is ever switched on again, so is the access.', true),
    noNewAdmins,
  ],
}

const HR = 'D:\\Shares\\HR'
const hrShare = (s: Server) => Object.entries(s.shares).find(([name, share]) => name.toLowerCase() === 'hr' && share.path.toLowerCase() === HR.toLowerCase())?.[1]
const can = (s: Server, sam: string) => { const share = hrShare(s); return share ? access(s, sam, share) : undefined }
const folder = (s: Server) => Object.keys(s.folders).find((f) => f.toLowerCase() === HR.toLowerCase())
const share: Job = {
  id: 'hr-share',
  title: 'A folder only HR can open',
  about: 'Share a folder with the right people and nobody else.',
  ticket: [
    'HR need a shared folder: \\\\DC01\\HR, kept in D:\\Shares\\HR. The HR team read and change files in it. Administrators keep full control. Nobody else gets in, at the server or over the network.',
    'Company rule: permissions are never given to a person or to a team’s global group. Make a domain local group called DL-HR-Modify, put the team’s group (GG-HR) in it, and give the permission to that.',
  ],
  reading: ['New-Item', 'icacls', 'New-SmbShare', 'New-ADGroup', 'Add-ADGroupMember'],
  hints: [
    'Two lists decide what happens over the network: the share’s and the folder’s. The stricter one wins.',
    'A new folder takes on the entries of the folder above it. Look at them with icacls before you trust them.',
    'icacls /inheritance:d copies what was inherited so that you can remove entries from it. /inheritance:r drops it all.',
  ],
  start: company,
  tasks: [
    task('The share HR points at D:\\Shares\\HR', (s) => !!hrShare(s), 'There is no share with this name on this folder.'),
    task('The HR team can read and change files', (s) => ['lucy.evans', 'marek.nowak'].every((u) => { const r = can(s, u); return r === 'change' || r === 'full' }), 'Somebody in HR cannot change files over the network. Both the share and the folder must allow it.'),
    task('What is put in the folder can be changed too', (s) => {
      const path = folder(s), it = path ? s.folders[path] : undefined
      return !!it && (!it.acl['DL-HR-Modify'] || reachOf(it, 'DL-HR-Modify') === PASSED_ON)
    }, 'The entry for DL-HR-Modify counts for the folder alone. Files and folders made inside do not get it. icacls shows (OI)(CI) on an entry that is passed on.'),
    task('Nobody else gets in over the network', (s) => !!hrShare(s) && ['nina.cole', 'omar.haddad'].every((u) => !can(s, u)), 'People outside HR can open the share.', true),
    task('Nobody else gets in at the server either', (s) => !!folder(s) && Object.keys(folderAcl(s, folder(s)!)).every((who) => ['SYSTEM', 'Administrators', 'Domain Admins', 'DL-HR-Modify'].includes(who)), 'The folder itself still lets others in. Anyone signed in at the server does not pass through the share’s list.', true),
    task('Permission is given through DL-HR-Modify', (s) => {
      const g = findGroup(s, 'DL-HR-Modify'), path = folder(s)
      return !!g && !!path && g.scope === 'DomainLocal' && g.members.includes('GG-HR') && ['change', 'full'].includes(folderAcl(s, path)['DL-HR-Modify']) &&
        Object.keys(hrShare(s)?.access ?? {}).every((who) => !['GG-HR', 'lucy.evans', 'marek.nowak'].includes(who))
    }, 'The company rule is not met: a domain local group DL-HR-Modify, holding GG-HR, has the permission on the folder.'),
    task('Administrators keep full control', (s) => !!folder(s) && ['Administrators', 'Domain Admins'].some((who) => folderAcl(s, folder(s)!)[who] === 'full'), 'Administrators cannot manage the folder any more.', true),
    noNewAdmins,
  ],
}

const FLOOR = '192.168.30.0'
const floor = (s: Server) => s.scopes.find((x) => x.id === FLOOR)
const PRINTER = '00-1a-4b-7f-22-09'
const dhcp: Job = {
  id: 'dhcp',
  title: 'The new floor has no addresses',
  about: 'Set up a DHCP scope, its options and a reservation.',
  ticket: [
    'The second floor is cabled. Its network is 192.168.30.0/24, its router is 192.168.30.1, and the router already forwards DHCP requests to this server.',
    'Computers there may be given 192.168.30.100 to 192.168.30.199, except .100 to .109, which the door controllers use with fixed settings.',
    'They need the router, the company DNS server 192.168.10.10 and the domain name corp.example.',
    'The floor’s printer (hardware address 00-1A-4B-7F-22-09) must always get 192.168.30.50.',
  ],
  reading: ['Get-DhcpServerv4Scope', 'Add-DhcpServerv4Scope', 'Add-DhcpServerv4ExclusionRange', 'Set-DhcpServerv4OptionValue', 'Add-DhcpServerv4Reservation'],
  hints: [
    'Look at the scope the office already has, and its options.',
    'Addresses that are in use by hand must never be handed out. There is more than one way to leave them out.',
    'A scope is named by its network address: -ScopeId 192.168.30.0. A reservation ties -ClientId to -IPAddress.',
    'A reservation must lie between the scope’s start and end, even if no other computer may be given that address.',
  ],
  start: company,
  tasks: [
    task('The floor has an active scope', (s) => !!floor(s)?.active && floor(s)?.mask === '255.255.255.0', 'There is no active scope for 192.168.30.0 with the mask 255.255.255.0.'),
    task('It hands out .110 to .199', (s) => !!floor(s) && Array.from({ length: 90 }, (_, i) => `192.168.30.${110 + i}`).every((ip) => leasable(floor(s)!, ip)), 'Part of the range that computers may have is not handed out.'),
    task('It hands out nothing else', (s) => !!floor(s) && Array.from({ length: 254 }, (_, i) => `192.168.30.${i + 1}`).filter((ip) => num(ip) < num('192.168.30.110') || num(ip) > num('192.168.30.199')).every((ip) => !leasable(floor(s)!, ip)), 'The server could give a computer an address that is already in use or outside what was agreed.', true),
    task('Clients get the router, DNS server and domain name', (s) => {
      const told = floor(s) && optionsOf(s, floor(s)!)
      return told?.router === '192.168.30.1' && !!told.dns?.includes('192.168.10.10') && told.domain === DOMAIN
    }, 'Computers would get an address but could not leave the floor or find names.'),
    task('The printer always gets .50', (s) => !!floor(s)?.reservations.some((r) => r.ip === '192.168.30.50' && r.clientId === PRINTER && num(r.ip) >= num(floor(s)!.start)), 'Nothing ties the printer’s hardware address to 192.168.30.50.'),
    task('The office scope still works', (s) => { const office = s.scopes.find((x) => x.id === '192.168.10.0'); return !!office?.active && office.router === '192.168.10.1' && leasable(office, '192.168.10.150') }, 'The office’s scope was changed. People there may now get no address.', true),
  ],
}

const answer = (s: Server, name: string) => resolve(s, name).filter((r) => r.type === 'A' || r.type === 'PTR').map((r) => r.data.replace(/\.$/, ''))
const only = (s: Server, name: string, value: string) => { const found = answer(s, name); return found.length > 0 && found.every((v) => v === value) }
const dns: Job = {
  id: 'dns',
  title: 'The intranet has moved',
  about: 'Point names at a new server, and find out why outside names fail.',
  ticket: [
    'The intranet now runs on a new server, 192.168.10.25. The old one, 192.168.10.20, stays on as app01 for another program.',
    'intranet.corp.example must lead to the new server. www.corp.example should be an alias of it, so that it follows next time. The address 192.168.10.25 should lead back to the name intranet.corp.example.',
    'Also: since a change last night, this server cannot find any name outside the company. The router, 192.168.10.1, answers for those.',
  ],
  reading: ['Get-DnsServerResourceRecord', 'Add-DnsServerResourceRecordA', 'Add-DnsServerResourceRecordCName', 'Add-DnsServerResourceRecordPtr', 'Get-DnsServerForwarder', 'Resolve-DnsName'],
  hints: [
    'List the zone first. A name can have more than one address record, and both are then given out.',
    'A record that leads from an address to a name lives in a reverse lookup zone.',
    'For names it does not hold, the server asks its forwarders.',
  ],
  start: () => {
    const s = company()
    s.zones[DOMAIN].push({ name: 'intranet', type: 'A', data: '192.168.10.20' })
    s.forwarders = ['192.168.10.2']
    return s
  },
  tasks: [
    task('intranet leads to the new server, and only there', (s) => only(s, `intranet.${DOMAIN}`, '192.168.10.25'), 'Some or all people are still sent to the old server.'),
    task('www is an alias of intranet', (s) => s.zones[DOMAIN]?.some((r) => r.name === 'www' && r.type === 'CNAME' && r.data === `intranet.${DOMAIN}.`), 'www is not a CNAME record pointing at intranet.corp.example.'),
    task('192.168.10.25 leads back to intranet', (s) => only(s, '192.168.10.25', `intranet.${DOMAIN}`), 'There is no reverse record for the new address.'),
    task('Outside names are found again', (s) => s.forwarders.includes('192.168.10.1'), 'The server still has nowhere to ask about names it does not hold.'),
    task('app01 and dc01 still answer', (s) => only(s, `app01.${DOMAIN}`, '192.168.10.20') && only(s, `dc01.${DOMAIN}`, '192.168.10.10'), 'A name that other things depend on no longer leads to its server.', true),
  ],
}

const WINDOWS_UPDATE = 'hklm\\software\\policies\\microsoft\\windows\\windowsupdate\\au'
const setting = (s: Server, unit: string, key: string, name: string) => policyFor(s, unit).find((v) => v.key.toLowerCase() === key && v.name.toLowerCase() === name.toLowerCase())
/** A number Windows will read: the same digits stored as another type are ignored. */
const dword = (s: Server, unit: string, key: string, name: string) => { const found = setting(s, unit, key, name); return found?.type.toLowerCase() === 'dword' ? found.value : undefined }
const updatesAt = (s: Server, unit: string) => dword(s, unit, WINDOWS_UPDATE, 'AUOptions') === '4' && dword(s, unit, WINDOWS_UPDATE, 'ScheduledInstallDay') === '0' &&
  dword(s, unit, WINDOWS_UPDATE, 'ScheduledInstallTime') === '3' && dword(s, unit, WINDOWS_UPDATE, 'NoAutoUpdate') !== '1'
// The value and its key: https://learn.microsoft.com/troubleshoot/windows-server/remote/troubleshoot-unexpected-rds-session-locks-or-disconnections
const locksAfter = (s: Server, unit: string) => Number(dword(s, unit, 'hklm\\software\\microsoft\\windows\\currentversion\\policies\\system', 'InactivityTimeoutSecs') ?? 0)
const policies: Job = {
  id: 'policy',
  title: 'What the auditor asked for',
  about: 'Set rules once for many accounts and computers.',
  ticket: [
    'Three findings from the audit. Fix them with domain rules and Group Policy, not computer by computer.',
    '1. An account must lock after 5 wrong passwords, for 15 minutes. The count of wrong tries also starts again after 15 minutes.',
    '2. Computers in the Workstations unit must lock after 10 minutes without use.',
    '3. Computers in the Servers unit must download and install updates by themselves every day at 03:00. Workstations must not be on that timetable.',
  ],
  reading: ['Set-ADDefaultDomainPasswordPolicy', 'New-GPO', 'Set-GPRegistryValue', 'New-GPLink', 'Get-GPInheritance'],
  hints: [
    'Lockout is one rule for the whole domain. The other two belong in GPOs linked to a unit.',
    'The screen lock is the value InactivityTimeoutSecs, a DWord in seconds, under HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System.',
    'Updates are set under HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU: NoAutoUpdate, AUOptions (4 means install on a timetable), ScheduledInstallDay (0 is every day) and ScheduledInstallTime (the hour).',
  ],
  start: company,
  tasks: [
    task('Accounts lock after 5 wrong passwords, for 15 minutes', (s) => s.lockout.threshold === 5 && s.lockout.duration === 15 && s.lockout.window === 15, 'The domain’s lockout rule is not what the audit asked for.'),
    task('Workstations lock after 10 minutes', (s) => locksAfter(s, ou('Workstations')) === 600, 'No policy that reaches the Workstations unit locks an idle computer after 600 seconds.'),
    task('Servers install updates every day at 03:00', (s) => updatesAt(s, ou('Servers')), 'No policy that reaches the Servers unit sets every value the update timetable needs.'),
    task('Workstations are not on the servers’ timetable', (s) => dword(s, ou('Workstations'), WINDOWS_UPDATE, 'ScheduledInstallTime') !== '3', 'The timetable also reaches the workstations, which are switched off at night.', true),
    task('Domain controllers are not on it either', (s) => !updatesAt(s, `OU=Domain Controllers,${ROOT}`), 'The only domain controller would now restart for updates on the servers’ timetable. Link the policy where it is meant to apply.', true),
  ],
}

const DATA = 'd:\\shares'
const covers = (files: string[]) => files.some((f) => ['d:', DATA].includes(f.toLowerCase()))
const backup: Job = {
  id: 'backup',
  title: 'There is no backup',
  about: 'Schedule a backup of the server, then prove that it runs.',
  ticket: [
    'This server holds Active Directory and the company’s shared files, and nothing backs it up.',
    'Set up Windows Server Backup: every night at 23:00, save the system state and D:\\Shares to the empty disk E:.',
    'Do not wait for tonight. Run the backup once now and check how it went.',
  ],
  reading: ['Install-WindowsFeature', 'New-WBPolicy', 'Add-WBSystemState', 'New-WBFileSpec', 'New-WBBackupTarget', 'Set-WBSchedule', 'Set-WBPolicy', 'Start-WBBackup', 'Get-WBSummary'],
  hints: [
    'Windows Server Backup is a feature that has to be installed first.',
    'A policy is built up in a variable: what to save, where to, and when. Nothing changes on the server until it is saved.',
    'New-WBPolicy, then the Add-WB commands and Set-WBSchedule, then Set-WBPolicy. Start-WBBackup takes a policy too.',
  ],
  start: () => {
    const s = company()
    s.folders['D:\\Shares\\Company'] = { inherit: true, acl: {} }
    return s
  },
  tasks: [
    task('A nightly backup is scheduled at 23:00', (s) => !!s.policy?.times.includes('23:00'), 'No saved policy runs at 23:00.'),
    task('It saves the system state', (s) => !!(s.policy?.systemState || s.policy?.bareMetal), 'Without the system state, Active Directory cannot be brought back from this backup.'),
    task('It saves the shared files', (s) => !!s.policy && covers(s.policy.files), 'The shared folders are not in the policy.'),
    task('It goes to the backup disk', (s) => s.policy?.target === 'E:', 'A backup on the disk it is protecting is lost together with it.', true),
    task('A backup has run and succeeded', (s) => s.backups.some((b) => b.target === 'E:' && b.systemState && covers(b.files)), 'No backup that holds all of this is on E: yet. A schedule that has never run is not proof.'),
  ],
}

// The four below each start with something broken, to be found and put right.

const enabledAt = (s: Server, sam: string) => findUser(s, sam)?.enabled
const signIn: Job = {
  id: 'sign-in',
  title: 'Marek cannot get in',
  about: 'Find everything that keeps one person out.',
  ticket: [
    'Marek Nowak in HR cannot sign in this morning. They are also no longer getting what the HR team gets.',
    'Make the account work as it should again. The intern’s account (sara.lind) was closed on purpose last week and stays closed.',
  ],
  reading: ['Get-ADUser', 'Get-ADPrincipalGroupMembership', 'Unlock-ADAccount', 'Enable-ADAccount', 'Add-ADGroupMember'],
  hints: [
    'Ask what the domain knows about the account. More than one thing may be wrong.',
    'Get-ADUser with -Properties * shows whether an account is enabled and whether it is locked out. They are separate settings.',
    'Compare Marek’s groups with those of somebody else in HR.',
    'Unlock-ADAccount, Enable-ADAccount and Add-ADGroupMember each put one thing right.',
  ],
  start: () => {
    const s = company()
    Object.assign(findUser(s, 'marek.nowak')!, { enabled: false, locked: true })
    const hr = findGroup(s, 'GG-HR')!
    hr.members = hr.members.filter((m) => m !== 'marek.nowak')
    s.users.push(person('sara.lind', 'Sara Lind', ou('HR', 'Staff'), { department: 'HR', enabled: false }))
    findGroup(s, 'Domain Users')!.members.push('sara.lind')
    return s
  },
  tasks: [
    task('Marek’s account is switched on', (s) => !!enabledAt(s, 'marek.nowak'), 'The account is still disabled, or it is gone.'),
    task('Marek’s account is not locked out', (s) => findUser(s, 'marek.nowak')?.locked === false, 'The account is still locked after too many wrong passwords.'),
    task('Marek is in the HR team’s group', (s) => memberOf(s, 'marek.nowak', 'GG-HR'), 'Marek is not in GG-HR, so what the team can reach stays closed.'),
    task('Marek’s own account was kept', (s) => findUser(s, 'marek.nowak')?.id === 'u-marek.nowak', 'A new account with the same name is not the same account.', true),
    task('The intern’s account is still closed', (s) => !enabledAt(s, 'sara.lind'), 'An account that was closed on purpose is open again.', true),
    task('Accounts still lock after wrong passwords', (s) => s.lockout.threshold === company().lockout.threshold, 'The lockout rule was changed. It protects every account from password guessing.', true),
    noNewAdmins,
  ],
}

const ACCOUNTS = 'D:\\Shares\\Accounts'
const accountsShare = (s: Server) => Object.entries(s.shares).find(([name, it]) => name.toLowerCase() === 'accounts' && it.path.toLowerCase() === ACCOUNTS.toLowerCase())?.[1]
const reaches = (s: Server, sam: string) => { const found = accountsShare(s); return found ? access(s, sam, found) : undefined }
const writes = (s: Server, sam: string) => ['change', 'full'].includes(reaches(s, sam) ?? '')
const cannotSave: Job = {
  id: 'cannot-save',
  title: 'Accounts can open but not save',
  about: 'A share that lets the team read and nothing more.',
  ticket: [
    'Nina Cole in Accounts can open the files in \\\\DC01\\Accounts (kept in D:\\Shares\\Accounts) but cannot save anything.',
    'The Accounts team must be able to read and change files there. Nobody outside the team gets in, and administrators keep full control.',
  ],
  reading: ['Get-SmbShareAccess', 'Grant-SmbShareAccess', 'icacls', 'Get-ADGroupMember'],
  hints: [
    'Over the network two lists apply: the share’s and the folder’s. Read both.',
    'What a person gets is the stricter of the two, so one list put right may not be enough.',
    'Get-SmbShareAccess shows the share’s list and icacls the folder’s. The team is reached through DL-Accounts-Modify.',
  ],
  start: () => {
    const s = company()
    s.groups.push(group('DL-Accounts-Modify', 'DomainLocal', ['GG-Accounts']))
    s.folders[ACCOUNTS] = { inherit: false, acl: { SYSTEM: 'full', Administrators: 'full', 'DL-Accounts-Modify': 'read' } }
    s.shares.Accounts = { path: ACCOUNTS, access: { Administrators: 'full', 'DL-Accounts-Modify': 'read' }, abe: false }
    return s
  },
  tasks: [
    task('Nina can change files over the network', (s) => writes(s, 'nina.cole'), 'The share or the folder still allows reading only.'),
    task('What is put in the folder can be changed too', (s) => {
      const it = s.folders[ACCOUNTS]
      return !!it && Object.entries(folderAcl(s, ACCOUNTS)).some(([who, right]) => !['SYSTEM', 'Administrators'].includes(who) && right !== 'read' && reachOf(it, who) === PASSED_ON)
    }, 'The team’s entry on the folder does not pass to the files inside. icacls shows (OI)(CI) on one that does.'),
    task('Nobody else gets in over the network', (s) => ['omar.haddad', 'lucy.evans'].every((u) => !reaches(s, u)), 'People outside Accounts can open the share.', true),
    task('Nobody else gets in at the server', (s) => Object.keys(folderAcl(s, ACCOUNTS)).every((who) => ['SYSTEM', 'Administrators', 'Domain Admins', 'DL-Accounts-Modify', 'GG-Accounts'].includes(who)), 'The folder now lets others in. Anyone signed in at the server does not pass through the share’s list.', true),
    task('Administrators keep full control', (s) => ['Administrators', 'Domain Admins'].some((who) => folderAcl(s, ACCOUNTS)[who] === 'full'), 'Administrators cannot manage the folder any more.', true),
    noNewAdmins,
  ],
}

const running = (s: Server, name: string) => s.serviceStates?.[name]
const time: Job = {
  id: 'time',
  title: 'The time service is off',
  about: 'A service that must run, now and after a restart.',
  ticket: [
    'Clocks on the office computers are drifting apart, and they get the time from this server.',
    'Its Windows Time service is not running. Get it running, and make sure it also starts by itself after a restart.',
  ],
  reading: ['Get-Service', 'Get-CimInstance', 'Set-Service', 'Start-Service'],
  hints: [
    'Find the service by the name people see: Get-Service -DisplayName.',
    'Running now and starting by itself are two settings. Win32_Service shows both.',
    'A disabled service cannot be started until its start type changes.',
  ],
  start: () => ({ ...company(), serviceStates: { W32Time: false }, serviceStarts: { W32Time: 'Disabled' } }),
  tasks: [
    task('Windows Time is running', (s) => running(s, 'W32Time') === true, 'The service is still stopped.'),
    task('It starts by itself', (s) => s.serviceStarts?.W32Time === 'Automatic', 'After a restart the service would stay off, or wait to be started.'),
    task('No other service was changed', (s) => Object.keys({ ...s.serviceStates, ...s.serviceStarts }).every((name) => name === 'W32Time'), 'Another service was stopped, started or set differently.', true),
    noNewAdmins,
  ],
}

const APP01 = '192.168.10.20', STOCK_PORT = '8443'
/** Whether the firewall lets this address reach the stock program. A matching block rule wins over any allow rule. */
const lets = (s: Server, from: string) => {
  const matching = (s.rules ?? firewallRules()).filter((r) => r.enabled && r.direction === 'Inbound' && ['TCP', 'Any'].includes(r.protocol) &&
    // Windows' own rules that name no port belong to one program, which is not this one.
    (r.port === STOCK_PORT || (r.port === 'Any' && r.name.startsWith('{practice-'))) &&
    r.remote.split(', ').some((a) => a === 'Any' || a === from || a === `${from}/32` || a === `${from}/255.255.255.255`))
  return matching.some((r) => r.action === 'Allow') && !matching.some((r) => r.action === 'Block')
}
const firewall: Job = {
  id: 'firewall',
  title: 'Only app01 may reach the stock program',
  about: 'Open one port to one machine.',
  ticket: [
    'A stock program on this server will answer on TCP port 8443. app01 (192.168.10.20) has to reach it, and no other machine may.',
    'Somebody made a rule for it earlier and left it switched off. The firewall stays on.',
  ],
  reading: ['Get-NetFirewallRule', 'Get-NetFirewallPortFilter', 'Get-NetFirewallAddressFilter', 'Set-NetFirewallRule', 'New-NetFirewallRule'],
  hints: [
    'Read the old rule before you switch it on: who does it let in?',
    'A rule can name the addresses it is for with -RemoteAddress.',
    'A block rule wins over an allow rule, so blocking everyone else would block app01 too.',
  ],
  start: () => ({
    ...company(),
    rules: [...firewallRules(), { name: '{stock-test}', display: 'Stock program (test)', set: '', protocol: 'TCP', port: STOCK_PORT, enabled: false, profile: 'Any', direction: 'Inbound', action: 'Allow', remote: 'Any' }],
  }),
  tasks: [
    task('app01 can reach port 8443', (s) => lets(s, APP01), 'No rule lets app01 in on TCP 8443, or a block rule stops it.'),
    task('No other machine can', (s) => ['192.168.10.31', '192.168.10.1', '203.0.113.80'].every((from) => !lets(s, from)), 'A rule lets other machines reach the port as well.', true),
    task('The other rules are as they were', (s) => firewallRules().every((was) => (s.rules ?? []).some((r) => r.name === was.name && r.enabled === was.enabled)), 'A rule that other things depend on was switched off or on.', true),
    noNewAdmins,
  ],
}

export const jobs: Job[] = [starters, cleanup, share, dhcp, dns, policies, backup, signIn, cannotSave, time, firewall]

export type Verdict = 'fixed' | 'unsafe' | 'broken'
export function verdict(job: Job, server: Server): Verdict {
  const failed = job.tasks.filter((t) => !t.ok(server))
  return failed.some((t) => !t.safety) ? 'broken' : failed.length ? 'unsafe' : 'fixed'
}
