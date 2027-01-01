/** Every command the practice server answers. A new one goes in one of these files, or in a new one added here. */
import { webCmdlets } from './web'
import { ME, myGroups, PC, pcCmdlets } from './pc'
import { adCmdlets } from './ad'
import { computerCmdlets, groupTable } from './computer'
import { eventCmdlets } from './events'
import { fileCmdlets } from './files'
import { machineCmdlets } from './machine'
import { networkCmdlets } from './network'
import { policyCmdlets } from './policy'
import { reachCmdlets } from './reach'
import { serviceCmdlets } from './services'
import { many, text, type Call, type Cmdlet, type Obj } from './shell'

/** A SecureString: it prints as its type, never as what was typed. */
const hidden = (secure: string): Obj => ({ kind: 'Secure', ref: 'System.Security.SecureString', props: { Length: secure.length }, secure })

const small: Cmdlet[] = [
  { name: 'hostname', params: [], use: 'hostname', does: 'Shows the server’s name.', run: ({ server, print }) => print(server.pc ? PC : 'DC01') },
  { name: 'Import-Module', params: ['name'], use: 'Import-Module <name>', does: 'Loads a set of commands. The ones here are loaded already.', run: () => {} },
  {
    name: 'whoami', params: [], use: 'whoami', does: 'Shows who you are signed in as. /groups lists your groups.',
    run({ server, loose, print, fail }) {
      const asked = loose.flatMap(many).map(text).join(' ').toLowerCase()
      if (asked && asked !== '/groups') fail('Only whoami and whoami /groups are simulated.')
      print(...(asked ? (server.pc ? myGroups() : groupTable()) : [server.pc ? `${PC.toLowerCase()}\\${ME}` : 'corp\\administrator']))
    },
  },
  { name: 'Write-Output', params: ['inputobject'], use: 'Write-Output <text>', does: 'Prints a value.', run: ({ loose, print }) => print(...loose.flatMap(many).map(text)) },
  {
    name: 'Read-Host', params: ['prompt'], switches: ['assecurestring'], use: 'Read-Host -AsSecureString', does: 'Asks you to type a password, without showing it.',
    run(call: Call): Obj[] {
      if (!('assecurestring' in call.named)) call.fail('Only passwords are asked for here: Read-Host -AsSecureString.')
      return [hidden(call.ask().secure)]
    },
  },
  {
    name: 'New-TimeSpan', params: ['days', 'hours', 'minutes', 'seconds'], use: 'New-TimeSpan -Minutes 30', does: 'Makes a length of time, for a parameter that takes one.',
    run({ named, fail }): Obj[] {
      const [d, h, m, s] = ['days', 'hours', 'minutes', 'seconds'].map((unit) => (unit in named ? Number(text(named[unit])) : 0))
      const all = ((d * 24 + h) * 60 + m) * 60 + s
      if (!Number.isInteger(all) || all < 0) fail('Give whole numbers, for example -Minutes 30.')
      const two = (n: number) => String(Math.floor(n)).padStart(2, '0')
      const days = Math.floor(all / 86400), rest = all % 86400
      return [{ kind: 'TimeSpan', ref: `${days ? `${days}.` : ''}${two(rest / 3600)}:${two((rest % 3600) / 60)}:${two(rest % 60)}`, props: { Days: days, Hours: Math.floor(rest / 3600), Minutes: Math.floor((rest % 3600) / 60), Seconds: rest % 60, TotalMinutes: all / 60 } }]
    },
  },
  {
    name: 'ConvertTo-SecureString', params: ['string'], switches: ['asplaintext'], use: 'ConvertTo-SecureString <text> -AsPlainText -Force', does: 'Turns typed text into a password value.',
    run(call) {
      if (!('asplaintext' in call.named) || !('force' in call.named)) call.fail('Typed text needs -AsPlainText -Force.')
      return [hidden(text(call.named.string ?? call.loose[0] ?? call.input?.[0]))]
    },
  },
]

/**
 * The parameters each cmdlet takes without their names, in order, as Microsoft Learn numbers their positions. An empty
 * list takes none. A command that is not here reads its words itself.
 */
export const positions: Record<string, string[]> = Object.fromEntries(
  ([
    ['identity', 'Get-ADUser Set-ADUser Set-ADAccountPassword Enable-ADAccount Disable-ADAccount Unlock-ADAccount Remove-ADUser Get-ADGroup Get-ADGroupMember Get-ADPrincipalGroupMembership Get-ADOrganizationalUnit Get-ADComputer Get-ADObject Restore-ADObject Get-ADDefaultDomainPasswordPolicy Set-ADDefaultDomainPasswordPolicy'],
    ['name', 'New-ADUser New-ADOrganizationalUnit Get-SmbShare Set-SmbShare Remove-SmbShare Get-SmbShareAccess Grant-SmbShareAccess Revoke-SmbShareAccess Get-DnsServerZone Get-GPO New-GPO New-GPLink Remove-GPLink Set-GPRegistryValue Get-GPRegistryValue Remove-GPO Get-WindowsFeature Install-WindowsFeature Add-WindowsFeature'],
    ['name groupscope', 'New-ADGroup'],
    ['identity members', 'Add-ADGroupMember Remove-ADGroupMember'],
    ['identity memberof', 'Add-ADPrincipalGroupMembership Remove-ADPrincipalGroupMembership'],
    ['identity targetpath', 'Move-ADObject'],
    ['path', 'New-Item Remove-Item'],
    ['path filter', 'Get-ChildItem'],
    ['path destination', 'Move-Item'],
    ['driveletter', 'Get-Partition Get-Volume Get-PartitionSupportedSize'],
    ['taskname', 'Get-ScheduledTask Get-ScheduledTaskInfo Start-ScheduledTask Enable-ScheduledTask Disable-ScheduledTask'],
    ['path name', 'Get-ItemProperty'],
    ['filepath', 'Get-AuthenticodeSignature'],
    ['name path', 'New-SmbShare'],
    ['zonename name', 'Get-DnsServerResourceRecord Add-DnsServerResourceRecord'],
    ['zonename name ipv4address', 'Add-DnsServerResourceRecordA'],
    ['zonename name hostnamealias', 'Add-DnsServerResourceRecordCName'],
    ['zonename name ptrdomainname', 'Add-DnsServerResourceRecordPtr'],
    ['zonename name rrtype', 'Remove-DnsServerResourceRecord'],
    ['name replicationscope', 'Add-DnsServerPrimaryZone'],
    ['ipaddress', 'Set-DnsServerForwarder Add-DnsServerForwarder Remove-DnsServerForwarder'],
    ['name type', 'Resolve-DnsName'],
    ['scopeid', 'Get-DhcpServerv4Scope Set-DhcpServerv4Scope Remove-DhcpServerv4Scope Get-DhcpServerv4ExclusionRange Get-DhcpServerv4Reservation'],
    ['startrange endrange subnetmask name', 'Add-DhcpServerv4Scope'],
    ['scopeid startrange endrange', 'Add-DhcpServerv4ExclusionRange'],
    ['optionid value scopeid', 'Set-DhcpServerv4OptionValue'],
    ['scopeid ipaddress clientid', 'Add-DhcpServerv4Reservation'],
    ['target', 'Get-GPInheritance'],
    ['policy', 'Add-WBSystemState Add-WBBareMetalRecovery Set-WBPolicy Start-WBBackup'],
    ['policy filespec', 'Add-WBFileSpec'],
    ['policy volume', 'Add-WBVolume'],
    ['policy target', 'Add-WBBackupTarget'],
    ['policy schedule', 'Set-WBSchedule'],
    ['filespec', 'New-WBFileSpec'],
    ['volumepath', 'New-WBBackupTarget'],
    ['prompt', 'Read-Host'],
    ['name', 'Get-LocalUser Get-LocalGroup'],
    ['group', 'Get-LocalGroupMember'],
    ['classname', 'Get-CimInstance'],
    ['name', 'Get-Service Set-Service Start-Service Stop-Service Restart-Service'],
    ['logname', 'Get-WinEvent'],
    ['entry', 'Get-DnsClientCache'],
    ['computername', 'Test-NetConnection'],
    ['name', 'Get-NetFirewallRule Get-NetFirewallProfile Enable-NetFirewallRule Disable-NetFirewallRule'],
    ['path', 'Get-Content Get-Acl'],
    ['name', 'Import-Module'],
    ['string', 'ConvertTo-SecureString'],
    ['', 'New-TimeSpan Search-ADAccount Get-ADDomain Clear-DnsServerCache Get-DnsServerForwarder Get-NetTCPConnection Get-DnsClientServerAddress Clear-DnsClientCache Get-DhcpServerv4OptionValue New-WBPolicy Get-WBPolicy Get-WBVolume Get-WBSummary'],
  ] as const).flatMap(([order, names]) => names.split(' ').map((name) => [name, order ? order.split(' ') : []])),
)

/** Built when first asked for: these files and the shell import each other. */
let byName: Map<string, Cmdlet> | undefined
export const all = (): Cmdlet[] => [...adCmdlets, ...fileCmdlets, ...networkCmdlets, ...computerCmdlets, ...serviceCmdlets, ...eventCmdlets, ...reachCmdlets, ...machineCmdlets, ...webCmdlets, ...pcCmdlets, ...policyCmdlets, ...small]
export const cmdlet = (name: string) => (byName ??= new Map(all().map((c) => [c.name.toLowerCase(), c]))).get(name)
