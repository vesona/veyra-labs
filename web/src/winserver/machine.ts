/**
 * The computer under the server: its disks and files, scheduled tasks, installed updates, registry keys and what starts
 * by itself. Every value is this practice server's own. The clock stands at 12/29/2026 10:00.
 */
import { wildcard } from '../site/psline'
import { folderPath } from './files'
import { HOME, parentOf, type Server } from './model'
import { text, type Call, type Cmdlet, type Obj } from './shell'

export const TEMP = `${HOME}\\AppData\\Local\\Temp`
const GB = 1024 ** 3, MB = 1024 ** 2
const size = (bytes: number) => (bytes >= GB ? `${+(bytes / GB).toFixed(2)} GB` : `${+(bytes / MB).toFixed(2)} MB`)

/** The files a lesson looks through: the path, the size in bytes and when each last changed. */
const files: [path: string, bytes: number, changed: string][] = [
  ['C:\\Scripts\\report.ps1', 214, '11/3/2026   2:15 PM'],
  ['C:\\Windows\\Logs\\CBS\\CBS.log', 48_712_004, '12/29/2026   8:41 AM'],
  ['C:\\Windows\\Logs\\CBS\\CbsPersist_20261201.log', 96_402_118, '12/1/2026   3:12 AM'],
  ['C:\\Windows\\Logs\\DISM\\dism.log', 2_804_551, '12/9/2026   3:20 AM'],
  ['C:\\Windows\\Logs\\MoSetup\\UpdateAgent.log', 811_020, '12/9/2026   3:02 AM'],
  ['C:\\Windows\\Logs\\WindowsUpdate\\WindowsUpdate.etl', 1_310_720, '12/28/2026   3:00 AM'],
  ['C:\\Windows\\Logs\\setupact.log', 17_402, '12/9/2026   3:24 AM'],
  [`${HOME}\\Downloads\\backup-agent-setup.msi`, 84_213_760, '12/28/2026   8:55 AM'],
  [`${HOME}\\Downloads\\server-export.zip`, 2_418_034_115, '12/27/2026   4:10 PM'],
  [`${HOME}\\Downloads\\notes.txt`, 1_204, '12/20/2026  11:02 AM'],
  [`${HOME}\\Downloads\\driver-pack.cab`, 512_884_211, '10/2/2026   9:30 AM'],
  [`${TEMP}\\install.log`, 48_110, '12/28/2026   8:56 AM'],
  [`${TEMP}\\msi4F2.tmp`, 1_048_576, '12/28/2026   8:56 AM'],
  [`${TEMP}\\upload-01.tmp`, 734_003_200, '12/29/2026   9:58 AM'],
]
const present = (server: Server) => files.filter(([path]) => !server.removed?.includes(path))
const under = (folder: string, path: string) => path.toLowerCase().startsWith(`${folder.toLowerCase().replace(/\\$/, '')}\\`)
const clean = (path: string) => path.replace(/\//g, '\\').replace(/(?<!:)\\+$/, '')

const fileObj = ([path, bytes, changed]: (typeof files)[number]): Obj => {
  const name = path.slice(path.lastIndexOf('\\') + 1), dot = name.lastIndexOf('.')
  return { kind: 'File', ref: path, view: ['Mode', 'LastWriteTime', 'Length', 'Name'], heading: `    Directory: ${parentOf(path)}`,
    // A folder listing words the time its own way; a selection of the property shows it in full.
    shown: { LastWriteTime: changed },
    props: { Mode: '-a----', LastWriteTime: changed.replace(/\s+(\d+:\d\d) /, ' $1:00 '), Length: bytes, Name: name, FullName: path, Extension: name.slice(dot), IsReadOnly: false } }
}

/** The files a folder holds, for Get-ChildItem. Undefined when no file lives there or below. */
export function filesIn(server: Server, path: string, deep: boolean): Obj[] | undefined {
  const folder = clean(path)
  const found = present(server).filter(([p]) => under(folder, p))
  if (!found.length && !files.some(([p]) => under(folder, p))) return undefined
  return found.filter(([p]) => deep || parentOf(p).toLowerCase() === folder.toLowerCase()).map(fileObj)
}

/** The files a command names: by path, with * and ?, or handed over by a pipe. */
function targets(call: Call): string[] {
  if (call.input) return call.input.map((o) => o.ref)
  const given = clean(text(call.named.path ?? call.loose[0]))
  if (!given) call.fail('Give the path.')
  const here = present(call.server).map(([p]) => p)
  const fits = wildcard(given)
  const found = here.filter((p) => (given.includes('*') ? fits.test(p) : p.toLowerCase() === given.toLowerCase()))
  if (!found.length && !given.includes('*')) call.fail(`Cannot find path '${given}' because it does not exist.`)
  return found
}
const take = (server: Server, paths: string[]) => { server.removed = [...server.removed ?? [], ...paths] }

type Volume = { letter: string; label: string; disk: number; size: number; free: number }
const volumes: Volume[] = [
  { letter: 'C', label: 'Windows', disk: 0, size: 63_624_425_472, free: 2_147_483_648 },
  { letter: 'D', label: 'Data', disk: 1, size: 107_357_401_088, free: 96_636_764_160 },
]
const volumeObj = (v: Volume): Obj => {
  const props = { DriveLetter: v.letter, FriendlyName: v.label, FileSystemType: 'NTFS', DriveType: 'Fixed', HealthStatus: 'Healthy', OperationalStatus: 'OK', SizeRemaining: v.free, Size: v.size }
  return { kind: 'Volume', ref: v.letter, view: Object.keys(props), shown: { SizeRemaining: size(v.free), Size: size(v.size) }, props }
}
const lettered = (call: Call): Volume[] => {
  const letter = text(call.named.driveletter ?? call.loose[0]).replace(/:$/, '').toUpperCase()
  if (!letter) return volumes
  const found = volumes.filter((v) => v.letter === letter)
  return found.length ? found : call.fail(`No MSFT_Volume objects found with property 'DriveLetter' equal to '${letter}'.  Verify the value of the property and retry.`)
}
const partitions = [
  { disk: 0, number: 1, letter: '', offset: 1_048_576, size: 104_857_600, type: 'System' },
  { disk: 0, number: 2, letter: '', offset: 105_906_176, size: 16_777_216, type: 'Reserved' },
  { disk: 0, number: 3, letter: 'C', offset: 122_683_392, size: 63_624_425_472, type: 'Basic' },
  { disk: 0, number: 4, letter: '', offset: 63_747_108_864, size: 676_331_520, type: 'Recovery' },
  { disk: 1, number: 1, letter: 'D', offset: 16_777_216, size: 107_357_401_088, type: 'Basic' },
]

const diskPath = (n: number) => `\\\\?\\scsi#disk&ven_msft&prod_virtual_disk#5&1f3a&0&00000${n}#{53f56307-b6bf-11d0-94f2-00a0c91efb8b}`

type Task = {
  name: string; path: string; state: 'Ready' | 'Disabled' | 'Running'; author: string; execute: string; args: string; user: string
  late: boolean; last: string; result: number; next: string
}
const task = (path: string, name: string, execute: string, args: string, more: Partial<Task> = {}): Task =>
  ({ path, name, execute, args, state: 'Ready', author: 'Microsoft Corporation', user: 'SYSTEM', late: true, last: '12/29/2026 3:00:00 AM', result: 0, next: '12/30/2026 3:00:00 AM', ...more })
const tasks: Task[] = [
  task('\\', 'Nightly report', 'powershell.exe', '-File C:\\Scripts\\report.ps1', { author: 'CORP\\Administrator', user: 'svc-report', late: false, last: '12/29/2026 1:00:00 AM', result: 1, next: '12/30/2026 1:00:00 AM' }),
  task('\\', 'Clean temporary files', 'cmd.exe', '/c del /q C:\\Temp\\*', { author: 'CORP\\Administrator', state: 'Disabled', last: '10/1/2026 2:00:00 AM', next: '' }),
  task('\\Microsoft\\Windows\\Defrag\\', 'ScheduledDefrag', '%windir%\\system32\\defrag.exe', '-c -h -k -g -$', { last: '12/27/2026 1:12:00 AM', next: '' }),
  task('\\Microsoft\\Windows\\DiskCleanup\\', 'SilentCleanup', '%windir%\\system32\\cleanmgr.exe', '/autoclean /d %systemdrive%', { user: 'Users', last: '12/28/2026 11:04:00 PM', next: '' }),
  task('\\Microsoft\\Windows\\Server Manager\\', 'ServerManager', '%windir%\\system32\\ServerManagerLauncher.exe', '', { user: 'Administrators', next: '' }),
  task('\\Microsoft\\Windows\\WindowsUpdate\\', 'Scheduled Start', 'C:\\Windows\\system32\\sc.exe', 'start wuauserv', { state: 'Running', last: '12/29/2026 9:59:00 AM' }),
]
const inner = (kind: string, props: Obj['props']): Obj => ({ kind, ref: kind, props })
const taskObj = (server: Server, t: Task): Obj => {
  const state = server.taskStates?.[t.name] ?? t.state
  return {
    kind: 'ScheduledTask', ref: t.name, view: ['TaskPath', 'TaskName', 'State'], widths: [46, 33, 10],
    props: {
      TaskPath: t.path, TaskName: t.name, State: state, Author: t.author,
      Actions: inner('TaskAction', { Id: '', Arguments: t.args, Execute: t.execute, WorkingDirectory: '', PSComputerName: '' }),
      Principal: inner('TaskPrincipal', { DisplayName: '', GroupId: '', Id: 'Author', LogonType: 'ServiceAccount', RunLevel: 'Limited', UserId: t.user, ProcessTokenSidType: 'Default', RequiredPrivilege: '', PSComputerName: '' }),
      Settings: inner('TaskSettings', { Enabled: state !== 'Disabled', StartWhenAvailable: t.late, Hidden: false, RunOnlyIfIdle: false, WakeToRun: false }),
    },
  }
}
/** The tasks a command names, by -TaskName and -TaskPath, each with * if wished. */
function namedTasks(call: Call): Task[] {
  const name = text(call.named.taskname ?? call.loose[0] ?? call.input?.[0]), path = text(call.named.taskpath)
  const found = tasks.filter((t) => (!name || wildcard(name).test(t.name)) && (!path || wildcard(path).test(t.path)))
  if (!found.length && !`${name}${path}`.includes('*')) call.fail(`No MSFT_ScheduledTask objects found with property 'TaskName' equal to '${name}'.  Verify the value of the property and retry.`)
  return found
}
const one = (call: Call): Task => {
  if (!text(call.named.taskname ?? call.loose[0] ?? call.input?.[0])) call.fail('Give -TaskName.')
  return namedTasks(call)[0]
}

const updates: [id: string, kind: string, on: string][] = [['KB5000101', 'Update', '11/11/2026'], ['KB5000204', 'Security Update', '11/11/2026'], ['KB5000317', 'Security Update', '12/9/2026']]

/** Registry keys a lesson reads, by path without the drive's backslash. */
const registry: Record<string, Record<string, string | number>> = {
  'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion': { ProductName: 'Windows Server 2025 Standard', CurrentBuild: '26100', InstallationType: 'Server' },
  'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Spooler': { DisplayName: '@%systemroot%\\system32\\spoolsv.exe,-1', ImagePath: 'C:\\Windows\\System32\\spoolsv.exe', ObjectName: 'LocalSystem', Start: 2 },
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run': { SecurityHealth: 'C:\\Windows\\system32\\SecurityHealthSystray.exe', BackupTray: '"C:\\Program Files\\Backup\\tray.exe"' },
  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run': { updater: 'C:\\Users\\Administrator\\AppData\\Roaming\\updater.exe /quiet' },
}
const startup: [name: string, command: string, location: string, user: string][] = [
  ['SecurityHealth', 'C:\\Windows\\system32\\SecurityHealthSystray.exe', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', 'Public'],
  ['BackupTray', '"C:\\Program Files\\Backup\\tray.exe"', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', 'Public'],
  ['updater', 'C:\\Users\\Administrator\\AppData\\Roaming\\updater.exe /quiet', 'HKU\\S-1-5-21-1004336348-1177238915-682003330-500\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', 'CORP\\Administrator'],
]
export const startupCommands = (): Obj[] => startup.map(([name, command, location, user]): Obj => ({
  kind: 'StartupCommand', ref: name, view: ['Command', 'Description', 'Name', 'Location', 'User'], props: { Name: name, Command: command, Description: name, Location: location, User: user },
}))
export const operatingSystem = (): Obj => ({
  kind: 'OperatingSystem', ref: 'Microsoft Windows Server 2025 Standard', view: ['Caption', 'Version', 'BuildNumber', 'LastBootUpTime'],
  props: { Caption: 'Microsoft Windows Server 2025 Standard', Version: '10.0.26100', BuildNumber: '26100', LastBootUpTime: 'Saturday, December 26, 2026 10:00:00 AM' },
})

/** What a file on the server says, for Get-Content. */
export const scripts: Record<string, string> = {
  'c:\\scripts\\report.ps1': '# Writes a list of stopped services for the morning.\n$stopped = Get-Service | Where-Object Status -eq \'Stopped\'\n$stopped | Out-File D:\\Reports\\stopped.txt',
}

const signed = 'CN=Microsoft Windows, O=Microsoft Corporation, L=Redmond, S=Washington, C=US'

const certificate = [['Subject', signed], ['Issuer', 'CN=Microsoft Windows Production PCA 2011, O=Microsoft Corporation, L=Redmond, S=Washington, C=US'],
  ['Serial Number', '3300000000PRACTICE'], ['Not Before', '1/15/2026 7:00:00 PM'], ['Not After', '1/13/2027 7:00:00 PM'], ['Thumbprint', '0000000000PRACTICE0000000000000000000000']]
  .map(([label, value]) => `[${label}]\n  ${value}\n`).join('\n')

export const machineCmdlets: Cmdlet[] = [
  {
    name: 'Get-Disk', params: ['number'], use: 'Get-Disk', does: 'Lists the disks.',
    run: (): Obj[] => [[0, 64 * GB], [1, 100 * GB]].map(([n, bytes]): Obj => {
      const props = { Number: n, FriendlyName: 'Msft Virtual Disk', SerialNumber: '', HealthStatus: 'Healthy', OperationalStatus: 'Online', Size: bytes, PartitionStyle: 'GPT' }
      return { kind: 'Disk', ref: String(n), view: Object.keys(props), shown: { Size: size(bytes) }, titles: { FriendlyName: 'Friendly Name', SerialNumber: 'Serial Number', Size: 'Total Size', PartitionStyle: 'Partition Style' }, props }
    }),
  },
  {
    name: 'Get-Partition', params: ['driveletter', 'disknumber'], use: 'Get-Partition', does: 'Lists the partitions of the disks.',
    run(call): Obj[] {
      const letter = text(call.named.driveletter).replace(/:$/, '').toUpperCase()
      return partitions.filter((p) => !letter || p.letter === letter).map((p): Obj => ({
        kind: 'Partition', ref: p.letter, view: ['PartitionNumber', 'DriveLetter', 'Offset', 'Size', 'Type'], heading: `   DiskPath: ${diskPath(p.disk)}`, widths: [16, 11, 41, 9], right: ['Size'], left: ['PartitionNumber', 'Offset'], shown: { Size: size(p.size) },
        props: { PartitionNumber: p.number, DriveLetter: p.letter, Offset: p.offset, Size: p.size, Type: p.type, DiskNumber: p.disk },
      }))
    },
  },
  {
    name: 'Get-Volume', params: ['driveletter'], use: 'Get-Volume -DriveLetter C', does: 'Shows each volume with its size and the room left.',
    run: (call) => lettered(call).map(volumeObj),
  },
  {
    name: 'Get-PartitionSupportedSize', params: ['driveletter'], use: 'Get-PartitionSupportedSize -DriveLetter C', does: 'Shows how small and how large a partition could be.',
    run(call): Obj[] {
      const [v] = lettered(call)
      return [{ kind: 'SupportedSize', ref: v.letter, props: { SizeMin: v.size - v.free, SizeMax: v.size } }]
    },
  },
  {
    name: 'Remove-Item', params: ['path'], switches: ['recurse', 'force'], use: 'Remove-Item <file>', does: 'Deletes files. -WhatIf says which, and deletes nothing.',
    whatIf: (paths) => paths.split('\n').filter(Boolean).map((p) => `What if: Performing the operation "Remove File" on target "${p}".`).join('\n'),
    run(call) {
      const found = targets(call)
      call.target = found.join('\n')
      take(call.server, found)
    },
  },
  {
    name: 'Move-Item', params: ['path', 'destination'], use: 'Move-Item <file> <folder>', does: 'Moves a file to another folder.',
    run(call) {
      const to = text(call.named.destination ?? call.loose[call.named.path === undefined && !call.input ? 1 : 0])
      if (!folderPath(call.server, to)) call.fail(`Could not find a part of the path '${to}'.`)
      const found = targets(call)
      call.target = found.map((p) => `Item: ${p} Destination: ${to}`).join('; ')
      // The file leaves its folder; where it goes is not looked through here.
      take(call.server, found)
    },
  },
  {
    name: 'Get-ScheduledTask', params: ['taskname', 'taskpath'], use: 'Get-ScheduledTask', does: 'Lists the scheduled tasks. .Actions, .Principal and .Settings are pieces of one.',
    run: (call) => namedTasks(call).map((t) => taskObj(call.server, t)),
  },
  {
    name: 'Get-ScheduledTaskInfo', params: ['taskname', 'taskpath'], use: 'Get-ScheduledTaskInfo -TaskName <name>', does: 'Shows when a task last ran, with what result, and when it runs next.',
    run(call): Obj[] {
      const t = one(call)
      // A task in a folder of its own is only found with -TaskPath, as on Windows.
      if (t.path !== '\\' && !('taskpath' in call.named) && !call.input) call.fail('The system cannot find the file specified.')
      return [inner('TaskInfo', { LastRunTime: t.last, LastTaskResult: t.result, NextRunTime: t.next, NumberOfMissedRuns: 0, TaskName: t.name, TaskPath: t.path, PSComputerName: '' })]
    },
  },
  ...(['Start', 'Enable', 'Disable'] as const).map((verb): Cmdlet => ({
    name: `${verb}-ScheduledTask`, params: ['taskname', 'taskpath'], use: `${verb}-ScheduledTask -TaskName <name>`, does: verb === 'Start' ? 'Runs a task now.' : `${verb}s a task.`,
    run(call) {
      const t = one(call)
      call.target = `${t.path}${t.name}`
      const state = verb === 'Disable' ? 'Disabled' : verb === 'Enable' ? 'Ready' : 'Running'
      if (verb === 'Start' && (call.server.taskStates?.[t.name] ?? t.state) === 'Disabled') call.fail('The task is disabled.')
      call.server.taskStates = { ...call.server.taskStates, [t.name]: state }
    },
  })),
  {
    name: 'Get-HotFix', params: ['id'], use: 'Get-HotFix', does: 'Lists installed updates.',
    run: () => updates.map(([id, kind, on]): Obj => ({
      kind: 'HotFix', ref: id, view: ['Source', 'Description', 'HotFixID', 'InstalledBy', 'InstalledOn'], widths: [13, 16, 13, 20],
      props: { Source: 'DC01', Description: kind, HotFixID: id, InstalledBy: 'NT AUTHORITY\\SYSTEM', InstalledOn: `${on} 12:00:00 AM` },
    })),
  },
  {
    name: 'Get-ItemProperty', params: ['path', 'name'], use: 'Get-ItemProperty <registry key>', does: 'Reads the values of a registry key.',
    run(call): Obj[] {
      const given = clean(text(call.named.path ?? call.loose[0]))
      const key = Object.keys(registry).find((k) => k.toLowerCase() === given.toLowerCase())
        ?? call.fail(`Cannot find path '${given}' because it does not exist.`)
      const [drive, ...rest] = key.split('\\')
      const full = `Microsoft.PowerShell.Core\\Registry::HKEY_${drive === 'HKLM:' ? 'LOCAL_MACHINE' : 'CURRENT_USER'}`
      return [inner('Registry', { ...registry[key], PSPath: [full, ...rest].join('\\'), PSParentPath: [full, ...rest.slice(0, -1)].join('\\'), PSChildName: rest.at(-1)!, PSDrive: drive.slice(0, -1), PSProvider: 'Microsoft.PowerShell.Core\\Registry' })]
    },
  },
  {
    name: 'Get-AuthenticodeSignature', params: ['filepath'], use: 'Get-AuthenticodeSignature <file>', does: 'Says whether a program’s signature is valid and who signed it.',
    run(call): Obj[] {
      const path = clean(text(call.named.filepath ?? call.loose[0]))
      const ours = /^C:\\Windows\\(explorer|notepad)\.exe$|^C:\\Windows\\system32\\SecurityHealthSystray\.exe$/i.test(path)
      const unsigned = /\\(updater|tray)\.exe$/i.test(path)
      if (!ours && !unsigned) call.fail(`Cannot find path '${path}' because it does not exist.`)
      const name = path.slice(path.lastIndexOf('\\') + 1)
      return [{ kind: 'Signature', ref: path, view: ['SignerCertificate', 'Status', 'Path'], widths: [41, 38], heading: `    Directory: ${parentOf(path)}`, shown: { SignerCertificate: ours ? '0000000000PRACTICE0000000000000000000000' : '' },
        props: { SignerCertificate: ours ? certificate : '', Status: ours ? 'Valid' : 'NotSigned', Path: name } }]
    },
  },
]
