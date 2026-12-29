/** The Storage cmdlets, for the server's system disk and its second one (site/volumes.ts). */
import type { Site } from '../site/model'
import type { Args } from '../site/psline'
import { DATA_GB, SYSTEM_GB, dataDisk, format, initialize, partition, removePartition, setOnline, type Stepped } from '../site/volumes'

type Result = { site: Site; out: string[] }

export const diskParams: Record<string, [string[], string[]?]> = {
  'get-disk': [['number']],
  'get-volume': [['driveletter']],
  'set-disk': [['number', 'isoffline']],
  'initialize-disk': [['number', 'partitionstyle']],
  'new-partition': [['disknumber', 'driveletter'], ['usemaximumsize', 'assigndriveletter']],
  'format-volume': [['driveletter', 'filesystem', 'newfilesystemlabel']],
  'remove-partition': [['driveletter', 'disknumber']],
}
export const diskNames = ['Get-Disk', 'Get-Volume', 'Set-Disk', 'Initialize-Disk', 'New-Partition', 'Format-Volume', 'Remove-Partition']

const table = (head: string[], rows: string[][]) => {
  const all = [head, head.map((h) => '-'.repeat(h.length)), ...rows]
  const wide = head.map((_, i) => Math.max(...all.map((r) => r[i].length)))
  return ['', ...all.map((r) => r.map((c, i) => c.padEnd(wide[i])).join(' ').trimEnd()), '']
}

export function diskCommand(site: Site, name: string, { named, loose }: Args, fail: (...out: string[]) => Result): Result {
  const d = dataDisk(site), v = d.volume
  const done = (s: Stepped, out: string[] = []): Result => ('error' in s ? fail(s.error) : { site: s.site, out })
  const letter = (named.driveletter ?? (name === 'format-volume' || name === 'remove-partition' || name === 'get-volume' ? loose[0] : undefined))?.replace(/:$/, '').toUpperCase()

  if (name === 'get-disk') {
    const rows = [['0', 'System disk', 'Online', `${SYSTEM_GB} GB`, 'GPT'], ['1', 'Data disk', d.online ? 'Online' : 'Offline', `${DATA_GB} GB`, d.style ?? 'RAW']]
    const wanted = named.number ?? loose[0]
    const some = wanted === undefined ? rows : rows.filter((r) => r[0] === wanted)
    return some.length ? { site, out: table(['Number', 'FriendlyName', 'OperationalStatus', 'TotalSize', 'PartitionStyle'], some) } : fail(`No MSFT_Disk objects found with property 'Number' equal to '${wanted}'.  Verify the value of the property and retry.`)
  }
  if (name === 'get-volume') {
    const rows = [['C', 'System', 'NTFS', `${SYSTEM_GB} GB`], ...(d.online && v ? [[v.letter, v.label, v.formatted ? 'NTFS' : 'Unknown', `${DATA_GB} GB`]] : [])]
    const some = letter ? rows.filter((r) => r[0] === letter) : rows
    return some.length ? { site, out: table(['DriveLetter', 'FileSystemLabel', 'FileSystem', 'Size'], some) } : fail(`No MSFT_Volume objects found with property 'DriveLetter' equal to '${letter}'.  Verify the value of the property and retry.`)
  }

  if (name === 'format-volume' || name === 'remove-partition') {
    if (letter === 'C') return fail('The system volume is left as it is in this simulation.')
    if (name === 'format-volume') {
      if (!v || v.letter !== letter) return fail(`No volume has the drive letter '${letter ?? ''}'.`)
      if (named.filesystem && !/^ntfs$/i.test(named.filesystem)) return fail('Only NTFS is simulated on this server.')
      return done(format(site, named.newfilesystemlabel ?? ''))
    }
    if (!v || (letter ? v.letter !== letter : named.disknumber !== '1')) return fail('Name the partition with -DriveLetter.')
    return done(removePartition(site))
  }

  const number = named.number ?? named.disknumber ?? loose[0]
  if (number === '0') return fail('The system disk is left as it is in this simulation.')
  if (number !== '1') return fail(number === undefined ? 'Name the disk by its number.' : `No MSFT_Disk objects found with property 'Number' equal to '${number}'.  Verify the value of the property and retry.`)
  if (name === 'set-disk') {
    if (!/^\$?(true|false)$/i.test(named.isoffline ?? '')) return fail('Say -IsOffline $true or -IsOffline $false.')
    return done(setOnline(site, /false$/i.test(named.isoffline)))
  }
  if (name === 'initialize-disk') {
    const style = (named.partitionstyle ?? 'GPT').toUpperCase()
    return style === 'GPT' || style === 'MBR' ? done(initialize(site, style)) : fail('-PartitionStyle is GPT or MBR.')
  }
  if (!('usemaximumsize' in named)) return fail('Add -UseMaximumSize. This server makes one partition from the whole disk.')
  if (!named.driveletter && !('assigndriveletter' in named)) return fail('Add -AssignDriveLetter, or -DriveLetter with a letter.')
  const made = partition(site, named.driveletter ?? 'D')
  return done(made, 'error' in made ? [] : table(['PartitionNumber', 'DriveLetter', 'Size'], [['1', dataDisk(made.site).volume!.letter, `${DATA_GB} GB`]]))
}

/** The disk's part of what was done, as typed and as clicked (see `done` in powershell.ts). */
export function diskSteps(before: Site, after: Site, put: (command: string, click: string) => void) {
  const was = dataDisk(before), is = dataDisk(after)
  if (was.online !== is.online) put(`Set-Disk -Number 1 -IsOffline $${is.online ? 'false' : 'true'}`, `Disk Management: Disk 1, ${is.online ? 'Online' : 'Offline'}`)
  if (!was.style && is.style) put(`Initialize-Disk -Number 1 -PartitionStyle ${is.style}`, `Disk Management: initialize Disk 1 as ${is.style}`)
  if (was.volume && was.volume.letter !== is.volume?.letter) put(`Remove-Partition -DriveLetter ${was.volume.letter}`, `Disk Management: delete volume ${was.volume.letter}:`)
  if (is.volume && was.volume?.letter !== is.volume.letter) put(`New-Partition -DiskNumber 1 -UseMaximumSize -DriveLetter ${is.volume.letter}`, `Disk Management: new simple volume ${is.volume.letter}:`)
  if (is.volume?.formatted && (!was.volume?.formatted || was.volume.label !== is.volume.label)) put(`Format-Volume -DriveLetter ${is.volume.letter} -FileSystem NTFS -NewFileSystemLabel "${is.volume.label}"`, `Disk Management: format ${is.volume.letter}:`)
}
