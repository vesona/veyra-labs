/**
 * The practice PC: a Windows 11 computer that is in no domain, where the learner is signed in as alex, an administrator
 * in a window that was not started as administrator. Lessons about this computer's own accounts use it.
 */
import { company, type Server } from './model'
import { text, type Call, type Cmdlet, type Obj } from './shell'
import { startingDisk, type Disk } from './userfiles'

export const PC = 'PRACTICE-PC'
export const ME = 'alex'
export const MY_HOME = `C:\\Users\\${ME}`

export type Account = { name: string; full?: string; enabled: boolean; rid: number; about: string }
export type LocalGroup = { name: string; rid: number; about: string; members: string[] }
export type Pc = { accounts: Account[]; groups: LocalGroup[]; /** Its files, and the folder the console stands in. */ disk: Disk; cwd: string }

const sid = (rid: number) => `S-1-5-21-2718281828-3141592653-1618033988-${rid}`

export function ownComputer(): Server {
  const account = (name: string, rid: number, enabled: boolean, about = '', full?: string): Account => ({ name, rid, enabled, about, full })
  const group = (name: string, rid: number, about: string, members: string[] = []): LocalGroup => ({ name, rid, about, members })
  return {
    ...company(),
    pc: {
      disk: startingDisk(), cwd: MY_HOME,
      accounts: [
        account('Administrator', 500, false, 'Built-in account for administering the computer/domain'),
        account(ME, 1001, true, '', 'Alex Reed'),
        account('DefaultAccount', 503, false, 'A user account managed by the system.'),
        account('Guest', 501, false, 'Built-in account for guest access to the computer/domain'),
        account('WDAGUtilityAccount', 504, false, 'A user account managed and used by the system for Windows Defender Application Guard scenarios.'),
      ],
      // A real PC has more built-in groups than these.
      groups: [
        group('Administrators', 544, 'Administrators have complete and unrestricted access to the computer/domain', ['Administrator', ME]),
        group('Backup Operators', 551, 'Backup Operators can override security restrictions for the sole purpose of backing up or restoring files'),
        group('Event Log Readers', 573, 'Members of this group can read event logs from local machine'),
        group('Guests', 546, 'Guests have the same access as members of the Users group by default, except for the Guest account which is further restricted', ['Guest']),
        group('Performance Log Users', 559, 'Members of this group may schedule logging of performance counters, enable trace providers, and collect event traces both locally and via remote access to this computer'),
        group('Power Users', 547, 'Power Users are included for backwards compatibility and possess limited administrative powers'),
        group('Remote Desktop Users', 555, 'Members in this group are granted the right to logon remotely'),
        group('Remote Management Users', 580, 'Members of this group can access WMI resources over management protocols (such as WS-Management via the Windows Remote Management service).'),
        group('Users', 545, 'Users are prevented from making accidental or intentional system-wide changes and can run most applications', [ME]),
      ],
    },
  }
}

/** What whoami /groups shows in a window that was not started as administrator. */
export function myGroups(): string[] {
  const always = 'Mandatory group, Enabled by default, Enabled group'
  const rows = [
    ['Everyone', 'Well-known group', 'S-1-1-0', always],
    ['NT AUTHORITY\\Local account and member of Administrators group', 'Well-known group', 'S-1-5-114', 'Group used for deny only'],
    ['BUILTIN\\Administrators', 'Alias', 'S-1-5-32-544', 'Group used for deny only'],
    ['BUILTIN\\Users', 'Alias', 'S-1-5-32-545', always],
    ['NT AUTHORITY\\INTERACTIVE', 'Well-known group', 'S-1-5-4', always],
    ['NT AUTHORITY\\Authenticated Users', 'Well-known group', 'S-1-5-11', always],
    ['NT AUTHORITY\\Local account', 'Well-known group', 'S-1-5-113', always],
    ['Mandatory Label\\Medium Mandatory Level', 'Label', 'S-1-16-8192', ''],
  ]
  const titles = ['Group Name', 'Type', 'SID', 'Attributes']
  const widths = titles.map((t, i) => Math.max(t.length, ...rows.map((r) => r[i].length)))
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join(' ').trimEnd()
  return ['', 'GROUP INFORMATION', '-----------------', '', line(titles), line(widths.map((w) => '='.repeat(w))), ...rows.map(line)]
}

const pcOf = (call: Call) => call.server.pc ?? call.fail('The accounts of this server are the domain’s: use Get-ADUser and Get-ADGroup.')
const named = (call: Call) => text(call.named.name ?? call.loose[0])
const is = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

const localUser = (a: Account): Obj => ({
  kind: 'LocalUser', ref: a.name, view: ['Name', 'Enabled', 'Description'], cut: { Description: 90 },
  props: { Name: a.name, Enabled: a.enabled, Description: a.about, SID: sid(a.rid) },
})

/** net user <name>, the older command that also knows about passwords and sign-in hours. */
function netUser(call: Call, a: Account) {
  const row = (label: string, value = '') => `${label.padEnd(29)}${value}`
  const groups = call.server.pc!.groups.filter((g) => g.members.includes(a.name)).map((g) => `*${g.name}`)
  call.print(
    row('User name', a.name), row('Full Name', a.full), row('Comment', a.about), row("User's comment"), row('Country/region code', '000 (System Default)'),
    row('Account active', a.enabled ? 'Yes' : 'No'), row('Account expires', 'Never'), '',
    row('Password last set', '11/3/2026 9:12:40 AM'), row('Password expires', 'Never'), row('Password changeable', '11/3/2026 9:12:40 AM'),
    row('Password required', 'Yes'), row('User may change password', 'Yes'), '',
    row('Workstations allowed', 'All'), row('Logon script'), row('User profile'), row('Home directory'), row('Last logon', a.name === ME ? '12/29/2026 8:15:22 AM' : 'Never'), '',
    row('Logon hours allowed', 'All'), '',
    row('Local Group Memberships', groups.map((g) => g.padEnd(21)).join(' ')), row('Global Group memberships', '*None'),
    'The command completed successfully.', '')
}

export const pcCmdlets: Cmdlet[] = [
  {
    name: 'Get-LocalUser', params: ['name'], use: 'Get-LocalUser', does: 'Lists the accounts kept on this computer.',
    run(call): Obj[] {
      const { accounts } = pcOf(call), name = named(call)
      if (!name) return accounts.map(localUser)
      return [localUser(accounts.find((a) => is(a.name, name)) ?? call.fail(`User ${name} was not found.`))]
    },
  },
  {
    name: 'Get-LocalGroup', params: ['name'], use: 'Get-LocalGroup', does: 'Lists the groups kept on this computer.',
    run(call): Obj[] {
      const { groups } = pcOf(call), name = named(call)
      const found = name ? [groups.find((g) => is(g.name, name)) ?? call.fail(`Group ${name} was not found.`)] : groups
      return found.map((g): Obj => ({ kind: 'LocalGroup', ref: g.name, view: ['Name', 'Description'], cut: { Description: 90 }, props: { Name: g.name, Description: g.about, SID: `S-1-5-32-${g.rid}` } }))
    },
  },
  {
    name: 'Get-LocalGroupMember', params: ['group', 'name'], use: 'Get-LocalGroupMember <group>', does: 'Lists who is in a group of this computer.',
    run(call): Obj[] {
      const name = text(call.named.group ?? call.named.name ?? call.loose[0])
      const group = pcOf(call).groups.find((g) => is(g.name, name)) ?? call.fail(`Group ${name || '(none given)'} was not found.`)
      return group.members.map((m): Obj => ({ kind: 'Principal', ref: m, view: ['ObjectClass', 'Name', 'PrincipalSource'], props: { ObjectClass: 'User', Name: `${PC}\\${m}`, PrincipalSource: 'Local' } }))
    },
  },
  {
    name: 'net', params: [], use: 'net user <name>', does: 'net user shows an account of this computer with its password and sign-in settings.',
    run(call) {
      const words = call.loose.map(text), { accounts } = pcOf(call)
      if (words[0]?.toLowerCase() !== 'user' || words.length > 2) call.fail('Only net user and net user <name> are simulated.')
      if (words.length === 1) return call.print('', `User accounts for \\\\${PC}`, '', '-'.repeat(79), ...[0, 3].map((i) => accounts.slice(i, i + 3).map((a) => a.name.padEnd(25)).join('').trimEnd()), 'The command completed successfully.', '')
      const found = accounts.find((a) => is(a.name, words[1])) ?? call.fail('The user name could not be found.')
      netUser(call, found)
    },
  },
]
