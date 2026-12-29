/** Group Policy, Windows features and Windows Server Backup. */
import { guid } from './ad'
import { ROOT, chainOf, linkedTo, type BackupPolicy, type Gpo, type Server } from './model'
import { folderPath } from './files'
import { many, text, type Call, type Cmdlet, type Obj, type Value } from './shell'

const gpoName = (call: Call, value: Value) => Object.keys(call.server.gpos).find((n) => n.toLowerCase() === text(value).toLowerCase())
const gpo = (call: Call): { name: string; it: Gpo } => {
  const given = call.named.name ?? call.input?.[0] ?? call.loose[0]
  const name = gpoName(call, given) ?? call.fail(`A GPO with name '${text(given)}' was not found in the corp.example domain.`)
  return { name, it: call.server.gpos[name] }
}
const gpoObj = (server: Server, name: string): Obj => {
  const { values, comment } = server.gpos[name]
  return {
    kind: 'Gpo', ref: name,
    props: {
      DisplayName: name, DomainName: 'corp.example', Owner: 'CORP\\Domain Admins', Id: guid(name), GpoStatus: 'AllSettingsEnabled', Description: comment ?? '',
      CreationTime: '12/29/2026 9:00:00 AM', ModificationTime: '12/29/2026 9:00:00 AM', UserVersion: 'AD Version: 0, SysVol Version: 0',
      ComputerVersion: `AD Version: ${values.length}, SysVol Version: ${values.length}`, WmiFilter: '',
    },
  }
}
const target = (call: Call, value: Value) => {
  const wanted = text(value).toLowerCase()
  return [ROOT, ...call.server.ous].find((o) => o.toLowerCase() === wanted) ?? (wanted === 'corp.example' ? ROOT : call.fail(`Active Directory path '${text(value)}' was not found. Give the distinguished name of a unit or of the domain.`))
}
const registry = (call: Call) => {
  const key = text(call.named.key).replace(/^HKEY_LOCAL_MACHINE/i, 'HKLM').replace(/^HKEY_CURRENT_USER/i, 'HKCU').replace(/\\+$/, '')
  if (!/^(HKLM|HKCU)\\/i.test(key)) call.fail('-Key starts with HKLM\\ or HKCU\\.')
  return key
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

function link(call: Call): Obj[] {
  const { it, name } = gpo(call)
  const to = target(call, call.named.target ?? call.fail('Give -Target.'))
  if ('linkenabled' in call.named && !/^yes$/i.test(text(call.named.linkenabled))) call.fail('This server makes enabled links only.')
  if (it.links.includes(to)) call.fail(`The GPO '${name}' is already linked to '${to}'.`)
  it.links.push(to)
  it.linked = { ...it.linked, [to]: call.server.next++ }
  const order = linkedTo(call.server, to).length
  return [{ kind: 'GpLink', ref: name, props: { GpoId: guid(name), DisplayName: name, Enabled: true, Enforced: false, Target: to, Order: order } }]
}

export const features: [string, string][] = [['AD-Domain-Services', 'Active Directory Domain Services'], ['DHCP', 'DHCP Server'], ['DNS', 'DNS Server'], ['FS-FileServer', 'File Server'], ['Windows-Server-Backup', 'Windows Server Backup']]

const needsBackup = (call: Call) => {
  if (!call.server.features.includes('Windows-Server-Backup')) call.fail('The Windows Server Backup feature is not installed on this server.')
}
/** A policy object held in a variable is a copy: the server takes it only with Set-WBPolicy. */
const policies = new WeakMap<object, BackupPolicy>()
const policyObj = (policy: BackupPolicy): Obj => {
  const props = {
    Schedule: policy.times, BackupTargets: policy.target ?? '', VolumesToBackup: policy.files.filter((f) => f.endsWith(':')),
    FilesSpecsToBackup: policy.files.filter((f) => !f.endsWith(':')), SystemState: policy.systemState, BMR: policy.bareMetal,
  }
  policies.set(props, policy)
  return { kind: 'WBPolicy', ref: 'policy', props }
}
const fresh = (): BackupPolicy => ({ systemState: false, bareMetal: false, files: [], times: [] })
/** The policy inside the object, changed in place so that the variable holding it changes too. */
function editing(call: Call, change: (policy: BackupPolicy) => void) {
  const given = call.named.policy ?? call.input?.[0] ?? call.loose[0]
  const object = given && typeof given === 'object' && 'kind' in given && given.kind === 'WBPolicy' ? given : call.fail('Give the policy with -Policy $policy. New-WBPolicy makes one.')
  const policy = policies.get(object.props) ?? call.fail('This policy object is out of date. Make it again with New-WBPolicy.')
  change(policy)
  Object.assign(object.props, policyObj(policy).props)
  policies.set(object.props, policy)
}

const volume = (call: Call, value: Value) => {
  const found = /^([a-z]):\\?$/i.exec(text(value))
  return found && 'CDE'.includes(found[1].toUpperCase()) ? `${found[1].toUpperCase()}:` : call.fail(`No volume ${text(value)}. This server has C:, D: and E:.`)
}
const targetObj = (path: string): Obj => ({ kind: 'WBTarget', ref: path, props: { Label: '', Path: path } })
const specObj = (path: string): Obj => ({ kind: 'WBFileSpec', ref: path, props: { FilePath: path } })

function backUp(call: Call, policy: BackupPolicy) {
  const where = policy.target ?? call.fail('The policy has no backup target.')
  if (!policy.systemState && !policy.bareMetal && !policy.files.length) call.fail('The policy has nothing to back up.')
  if (policy.files.some((f) => f.startsWith(where))) call.fail('The backup target cannot be a volume that is being backed up.')
  call.server.backups.push({ systemState: policy.systemState || policy.bareMetal, files: policy.bareMetal ? [...policy.files, 'C:'] : [...policy.files], target: where })
  call.print('Starting the backup operation...', `The backup operation to ${where} completed successfully.`)
}

export const policyCmdlets: Cmdlet[] = [
  {
    name: 'Get-GPO', params: ['name'], switches: ['all'], use: 'Get-GPO -All', does: 'Lists the Group Policy objects (GPOs).',
    run: (call) => ('all' in call.named ? Object.keys(call.server.gpos) : [gpo(call).name]).map((n) => gpoObj(call.server, n)),
  },
  {
    name: 'New-GPO', params: ['name', 'comment'], use: 'New-GPO -Name <name>', does: 'Creates an empty GPO. It does nothing until it is linked.',
    run(call) {
      const name = text(call.named.name ?? call.loose[0])
      if (!name) call.fail('Give -Name.')
      if (gpoName(call, name)) call.fail(`A GPO with the name '${name}' already exists.`)
      call.server.gpos[name] = { links: [], values: [], comment: text(call.named.comment) }
      return [gpoObj(call.server, name)]
    },
  },
  { name: 'New-GPLink', params: ['name', 'target', 'linkenabled'], use: 'New-GPLink -Name <gpo> -Target <unit>', does: 'Links a GPO to a unit or the domain, so that it applies there.', run: link },
  {
    name: 'Remove-GPLink', params: ['name', 'target'], use: 'Remove-GPLink -Name <gpo> -Target <unit>', does: 'Removes a link.',
    run(call) {
      const { it } = gpo(call), from = target(call, call.named.target)
      if (!it.links.includes(from)) call.fail(`There is no link to '${from}'.`)
      it.links = it.links.filter((l) => l !== from)
    },
  },
  {
    name: 'Set-GPRegistryValue', params: ['name', 'key', 'valuename', 'type', 'value'], use: 'Set-GPRegistryValue -Name <gpo> -Key <HKLM\\...> -ValueName <name> -Type DWord -Value <n>', does: 'Puts a registry setting into a GPO.',
    run(call) {
      const { it, name } = gpo(call), key = registry(call)
      const valueName = text(call.named.valuename), type = text(call.named.type)
      if (!valueName || call.named.value === undefined) call.fail('Give -ValueName, -Type and -Value.')
      if (!/^(dword|qword|string|expandstring|multistring|binary)$/i.test(type)) call.fail('-Type is DWord, String, ExpandString, MultiString, QWord or Binary.')
      if (many(call.named.valuename).length > 1) call.fail('This server sets one value at a time.')
      // A number is kept as Windows keeps it, so 03 and 0x3 are both 3.
      const typed = text(call.named.value), number = /^[dq]word$/i.test(type)
      if (number && !/^(\d+|0x[\da-f]+)$/i.test(typed)) call.fail(`Cannot store '${typed}' as a number. A ${type} takes a whole number.`)
      it.values = it.values.filter((v) => !(same(v.key, key) && same(v.name, valueName)))
      it.values.push({ key, name: valueName, type, value: number ? String(Number(typed)) : typed })
      return [gpoObj(call.server, name)]
    },
  },
  {
    name: 'Get-GPRegistryValue', params: ['name', 'key', 'valuename'], use: 'Get-GPRegistryValue -Name <gpo> -Key <HKLM\\...>', does: 'Shows the settings a GPO holds under a key.',
    run(call) {
      const { it } = gpo(call), key = registry(call)
      const found = it.values.filter((v) => same(v.key, key) && (!('valuename' in call.named) || same(v.name, text(call.named.valuename))))
      if (!found.length) call.fail('The GPO has no registry settings under that key.')
      return found.map((v): Obj => {
        const [hive, ...path] = v.key.split('\\')
        const machine = /^hklm$/i.test(hive), type = ['DWord', 'QWord', 'String', 'ExpandString', 'MultiString', 'Binary'].find((t) => same(t, v.type))!
        return {
          kind: 'GpRegistry', ref: v.name,
          props: { KeyPath: path.join('\\'), FullKeyPath: `${machine ? 'HKEY_LOCAL_MACHINE' : 'HKEY_CURRENT_USER'}\\${path.join('\\')}`, Hive: machine ? 'LocalMachine' : 'CurrentUser', PolicyState: 'Set', Value: v.value, Type: type, ValueName: v.name, HasValue: true },
        }
      })
    },
  },
  {
    name: 'Get-GPInheritance', params: ['target'], use: 'Get-GPInheritance -Target <unit>', does: 'Shows which GPOs reach a unit.',
    run(call) {
      const at = target(call, call.named.target ?? call.loose[0])
      const here = linkedTo(call.server, at), inherited = chainOf(at).flatMap((place) => linkedTo(call.server, place))
      const unit = /^OU=([^,]+)/.exec(at)?.[1]
      return [{ kind: 'GpInheritance', ref: at, props: { ContainerName: unit ?? 'corp', ContainerType: unit ? 'OU' : 'Domain', Path: at, GpoInheritanceBlocked: 'No', GpoLinks: here, InheritedGpoLinks: inherited } }]
    },
  },
  {
    name: 'Remove-GPO', params: ['name'], use: 'Remove-GPO -Name <gpo>', does: 'Deletes a GPO and its links.',
    run(call) {
      const { name } = gpo(call)
      if (name === 'Default Domain Policy') call.fail('The Default Domain Policy cannot be deleted.')
      delete call.server.gpos[name]
    },
  },

  {
    name: 'Get-WindowsFeature', params: ['name'], use: 'Get-WindowsFeature', does: 'Lists server features and whether each is installed.',
    run(call) {
      const wanted = text(call.named.name ?? call.loose[0]).toLowerCase().replace(/\*/g, '')
      return features.filter(([n]) => n.toLowerCase().includes(wanted)).map(([n, title]): Obj => ({ kind: 'Feature', ref: n, props: { DisplayName: title, Name: n, InstallState: call.server.features.includes(n) ? 'Installed' : 'Available' } }))
    },
  },
  ...['Install-WindowsFeature', 'Add-WindowsFeature'].map((command): Cmdlet => ({
    name: command, params: ['name'], switches: ['includemanagementtools', 'includeallsubfeature'], use: `${command} <name>`, does: 'Installs a server feature.',
    run(call) {
      for (const value of many(call.named.name ?? call.loose[0] ?? call.input)) {
        const found = features.find(([n]) => same(n, text(value))) ?? call.fail(`ArgumentNotValid: The role, role service, or feature name is not valid: '${text(value)}'.`)
        if (!call.server.features.includes(found[0])) call.server.features.push(found[0])
      }
      call.print('', 'Success Restart Needed Exit Code', '------- -------------- ---------', 'True    No             Success', '')
    },
  })),

  { name: 'New-WBPolicy', params: [], use: 'New-WBPolicy', does: 'Starts a new, empty backup policy. Keep it in a variable: $policy = New-WBPolicy.', run(call) { needsBackup(call); return [policyObj(fresh())] } },
  {
    name: 'Get-WBPolicy', params: [], switches: ['editable'], use: 'Get-WBPolicy', does: 'Shows the scheduled backup policy. -Editable gives a copy to change.',
    run(call) { needsBackup(call); return call.server.policy ? [policyObj(structuredClone(call.server.policy))] : [] },
  },
  { name: 'Add-WBSystemState', params: ['policy'], use: 'Add-WBSystemState -Policy $policy', does: 'Adds the system state (Active Directory, registry and boot files) to a policy.', run(call) { needsBackup(call); editing(call, (p) => { p.systemState = true }) } },
  { name: 'Add-WBBareMetalRecovery', params: ['policy'], use: 'Add-WBBareMetalRecovery -Policy $policy', does: 'Adds everything needed to rebuild the server on empty hardware.', run(call) { needsBackup(call); editing(call, (p) => { p.bareMetal = true; p.systemState = true }) } },
  {
    name: 'New-WBFileSpec', params: ['filespec'], switches: ['nonrecursive'], use: 'New-WBFileSpec -FileSpec <path>', does: 'Names folders to back up. Keep it in a variable.',
    run(call) {
      needsBackup(call)
      return many(call.named.filespec ?? call.loose[0]).map((v) => specObj(folderPath(call.server, text(v)) ?? call.fail(`The path ${text(v)} was not found.`)))
    },
  },
  {
    name: 'Add-WBFileSpec', params: ['policy', 'filespec'], use: 'Add-WBFileSpec -Policy $policy -FileSpec $files', does: 'Adds those files to a policy.',
    run(call) {
      needsBackup(call)
      const specs = many(call.named.filespec ?? call.input?.filter((o) => o.kind === 'WBFileSpec')).map((v) => (typeof v === 'object' && v && 'kind' in v && v.kind === 'WBFileSpec' ? v.ref : call.fail('-FileSpec takes what New-WBFileSpec made.')))
      if (!specs.length) call.fail('Give -FileSpec.')
      editing(call, (p) => { p.files.push(...specs) })
    },
  },
  {
    name: 'Get-WBVolume', params: ['volumepath'], switches: ['allvolumes', 'criticalvolumes'], use: 'Get-WBVolume -AllVolumes', does: 'Lists the server’s volumes.',
    run(call) {
      needsBackup(call)
      const all: [string, string][] = [['C:', 'System'], ['D:', 'Data'], ['E:', 'Backup disk (empty)']]
      const wanted = 'volumepath' in call.named ? volume(call, call.named.volumepath) : ''
      return all.filter(([p]) => !wanted || p === wanted).map(([p, label]): Obj => ({ kind: 'WBVolume', ref: p, props: { MountPath: p, VolumeLabel: label } }))
    },
  },
  {
    name: 'Add-WBVolume', params: ['policy', 'volume'], use: 'Add-WBVolume -Policy $policy -Volume (Get-WBVolume -VolumePath D:)', does: 'Adds a whole volume to a policy.',
    run(call) {
      needsBackup(call)
      const volumes = many(call.named.volume).map((v) => volume(call, typeof v === 'object' && v && 'kind' in v ? v.ref : v))
      if (!volumes.length) call.fail('Give -Volume.')
      editing(call, (p) => { p.files.push(...volumes) })
    },
  },
  {
    name: 'New-WBBackupTarget', params: ['volumepath', 'networkpath'], use: 'New-WBBackupTarget -VolumePath <drive>', does: 'Says where backups are stored. Keep it in a variable.',
    run(call) {
      needsBackup(call)
      if ('networkpath' in call.named) call.fail('This company keeps its server backups on the backup disk, not on a network folder.')
      return [targetObj(volume(call, call.named.volumepath ?? call.loose[0]))]
    },
  },
  {
    name: 'Add-WBBackupTarget', params: ['policy', 'target'], use: 'Add-WBBackupTarget -Policy $policy -Target $target', does: 'Adds the storage place to a policy.',
    run(call) {
      needsBackup(call)
      const to = call.named.target
      const path = to && typeof to === 'object' && 'kind' in to && to.kind === 'WBTarget' ? to.ref : call.fail('-Target takes what New-WBBackupTarget made.')
      editing(call, (p) => { p.target = path })
    },
  },
  {
    name: 'Set-WBSchedule', params: ['policy', 'schedule'], use: 'Set-WBSchedule -Policy $policy -Schedule 12:00', does: 'Sets the times of day the backup runs.',
    run(call) {
      needsBackup(call)
      const times = many(call.named.schedule ?? call.loose[call.named.policy === undefined && !call.input ? 1 : 0]).map((v) => {
        const found = /^(\d{1,2}):(\d{2})(?::00)?(?:\s*([ap])m)?$/i.exec(text(v)), half = found?.[3]?.toLowerCase()
        const typed = Number(found?.[1]), hour = half ? (typed % 12) + (half === 'p' ? 12 : 0) : typed
        return found && hour < 24 && !(half && (typed < 1 || typed > 12)) && Number(found[2]) < 60 ? `${String(hour).padStart(2, '0')}:${found[2]}` : call.fail(`'${text(v)}' is not a time of day such as 12:00.`)
      })
      if (!times.length) call.fail('Give -Schedule.')
      editing(call, (p) => { p.times = times })
    },
  },
  {
    name: 'Set-WBPolicy', params: ['policy'], switches: ['allowdeleteoldbackups'], use: 'Set-WBPolicy -Policy $policy', does: 'Saves a policy as the server’s scheduled backup.',
    run(call) {
      needsBackup(call)
      editing(call, (p) => {
        if (!p.times.length || !p.target) call.fail('A scheduled policy needs a schedule and a backup target.')
        if (!p.systemState && !p.files.length) call.fail('The policy has nothing to back up.')
        if (p.files.some((f) => f.startsWith(p.target!))) call.fail('The backup target cannot be a volume that is being backed up.')
        call.server.policy = structuredClone(p)
      })
    },
  },
  {
    name: 'Start-WBBackup', params: ['policy'], use: 'Start-WBBackup -Policy (Get-WBPolicy)', does: 'Runs a backup now, with the policy given.',
    run(call) {
      needsBackup(call)
      editing(call, (p) => backUp(call, p))
    },
  },
  {
    name: 'Get-WBSummary', params: [], use: 'Get-WBSummary', does: 'Shows how the last backups went.',
    run(call) {
      needsBackup(call)
      const last = call.server.backups.at(-1)
      return [{ kind: 'WBSummary', ref: 'summary', props: { NextBackupTime: call.server.policy?.times[0] ?? '', NumberOfVersions: call.server.backups.length, LastBackupResultHR: last ? 0 : '', LastBackupTarget: last?.target ?? '' } }]
    },
  },
]

