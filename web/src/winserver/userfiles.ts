/**
 * The practice PC's own files, which a lesson's practice folder is made in, and the commands that look through them.
 * The layouts are those of Windows PowerShell 5.1 on a real PC.
 */
import { wildcard } from '../site/psline'
import { MY_HOME } from './pc'
import { text, type Call, type Cmdlet, type Obj, type Value } from './shell'

/** A folder has no content. */
export type Entry = { content?: string; at: string }
export type Disk = Record<string, Entry>

const NOW = '12/29/2026 10:00:00 AM'
export const startingDisk = (): Disk => Object.fromEntries(['C:', 'C:\\Users', MY_HOME, `${MY_HOME}\\Desktop`, `${MY_HOME}\\Documents`, `${MY_HOME}\\Downloads`, 'C:\\Windows'].map((p) => [p, { at: '11/3/2026 9:12:40 AM' }]))

const nameOf = (path: string) => path.slice(path.lastIndexOf('\\') + 1)
const parent = (path: string) => path.slice(0, path.lastIndexOf('\\'))
/** The drive's root is written with its backslash. */
const written = (path: string) => (path.endsWith(':') ? `${path}\\` : path)

/** A typed path as a full one: relative to where the console stands, with . and .. worked out. */
function full(call: Call, given: string): string {
  const typed = given.replace(/\//g, '\\').replace(/^~(?=\\|$)/, MY_HOME)
  const from = /^[a-z]:/i.test(typed) ? typed : typed.startsWith('\\') ? `C:${typed}` : `${call.server.pc!.cwd}\\${typed}`
  const parts: string[] = []
  for (const part of from.split('\\')) {
    if (part === '..') { if (parts.length > 1) parts.pop() } else if (part && part !== '.') parts.push(part)
  }
  return parts.join('\\').replace(/^c:/i, 'C:')
}
const disk = (call: Call) => call.server.pc!.disk
/** The path as the disk spells it, whatever the case typed. */
const found = (call: Call, path: string) => Object.keys(disk(call)).find((k) => k.toLowerCase() === path.toLowerCase())
const isFolder = (call: Call, key: string) => disk(call)[key].content === undefined
const children = (call: Call, folder: string) => Object.keys(disk(call))
  .filter((k) => parent(k).toLowerCase() === folder.toLowerCase() && k.includes('\\'))
  .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'en', { sensitivity: 'base' }))
const below = (call: Call, folder: string) => Object.keys(disk(call)).filter((k) => k.toLowerCase().startsWith(`${folder.toLowerCase()}\\`))
const missing = (call: Call, path: string) => call.fail(`Cannot find path '${written(path)}' because it does not exist.`)

function item(call: Call, key: string): Obj {
  const { content, at } = disk(call)[key], folder = content === undefined, name = nameOf(key)
  const dot = name.lastIndexOf('.'), extension = dot < 0 ? '' : name.slice(dot)
  const [date, time, half] = at.split(' ')
  return {
    kind: folder ? 'Folder' : 'File', ref: key, heading: `    Directory: ${written(parent(key))}`,
    view: ['Mode', 'LastWriteTime', 'Length', 'Name'], widths: [13, 20, 14], right: ['LastWriteTime', 'Length'], headRight: ['LastWriteTime', 'Length'],
    shown: { LastWriteTime: `${date.padStart(10)}  ${`${time.replace(/:\d\d$/, '')} ${half}`.padStart(8)}`, ...(folder ? { Length: '' } : {}) },
    props: { Mode: folder ? 'd-----' : '-a----', LastWriteTime: at, ...(folder ? {} : { Length: content.length }), Name: name, FullName: key, Extension: extension,
      BaseName: dot < 0 ? name : name.slice(0, dot), DirectoryName: parent(key), IsReadOnly: false, PSIsContainer: folder },
  }
}
/** The paths a command names: by -Path with * and ?, or handed over by a pipe. */
function targets(call: Call, value: Value = call.named.path): string[] {
  if (value === undefined && call.input) return call.input.map((o) => (o.kind === 'Text' ? full(call, o.ref) : o.ref))
  const given = (Array.isArray(value) ? value : [value ?? '']).map(text).filter(Boolean)
  if (!given.length) call.fail('Give the path.')
  return given.flatMap((g) => {
    const path = full(call, g)
    if (!/[*?]/.test(path)) return [found(call, path) ?? missing(call, path)]
    const fits = wildcard(nameOf(path))
    return children(call, parent(path)).filter((k) => fits.test(nameOf(k)))
  })
}

function make(call: Call, path: string, content?: string): string {
  const folder = found(call, parent(path)) ?? call.fail(`Could not find a part of the path '${written(path)}'.`)
  if (!isFolder(call, folder)) call.fail(`Could not find a part of the path '${written(path)}'.`)
  if (/[<>:"|?*]/.test(nameOf(path))) call.fail('Illegal characters in path.')
  if (Object.keys(disk(call)).length > 300) call.fail('This practice PC holds only a few hundred files.')
  const key = `${folder}\\${nameOf(path)}`
  disk(call)[key] = { content, at: NOW }
  return key
}
function folderAt(call: Call, value: Value): Obj[] {
  const path = full(call, text(value))
  if (!text(value)) call.fail('Give the name of the folder.')
  if (found(call, path)) call.fail(`An item with the specified name ${written(path)} already exists.`)
  return [item(call, make(call, path))]
}

/** What a command writes: a list becomes one line each, and -NoNewline leaves out the line ends. */
const contentOf = (call: Call) => {
  const value = call.named.value ?? (call.input ? call.input.map((o) => o.ref) : call.fail('Give the text with -Value.'))
  const lines = (Array.isArray(value) ? value : [value]).map(text)
  return 'nonewline' in call.named ? lines.join('') : lines.map((l) => `${l}\r\n`).join('')
}
function write(call: Call, add: boolean) {
  const path = full(call, text(call.named.path ?? call.fail('Give the file with -Path.')))
  const key = found(call, path), text_ = contentOf(call)
  if (key && isFolder(call, key)) call.fail(`Access to the path '${key}' is denied.`)
  if (call.whatIf) { call.target = `Path: ${key ?? path}`; return }
  if (!key) make(call, path, text_)
  else disk(call)[key] = { content: add ? disk(call)[key].content + text_ : text_, at: NOW }
}

const readFile = (call: Call, key: string) => {
  if (isFolder(call, key)) call.fail(`Unable to get content because it is a directory: '${key}'. Please use 'Get-ChildItem' instead.`)
  const lines = disk(call)[key].content!.split(/\r?\n/)
  if (lines.at(-1) === '') lines.pop()
  return lines
}

function remove(call: Call, key: string) {
  const inner = below(call, key)
  if (inner.length && !('recurse' in call.named)) call.fail(`The item at ${key} has children and the Recurse parameter was not specified. Add -Recurse to remove it and what is in it.`)
  if (call.server.pc!.cwd.toLowerCase().startsWith(key.toLowerCase())) call.fail(`Cannot remove the item at '${key}' because it is in use.`)
  if (/^C:(\\Users(\\[^\\]+)?|\\Windows)?$/i.test(key)) call.fail('This practice PC keeps its own folders. Remove what you made.')
  call.target = key
  if (call.whatIf) { call.print(`What if: Performing the operation "Remove ${isFolder(call, key) ? 'Directory' : 'File'}" on target "${key}".`); return }
  for (const k of [...inner, key]) delete disk(call)[k]
}

function copy(call: Call, move: boolean) {
  const to = full(call, text(call.named.destination ?? call.fail('Give -Destination.')))
  for (const key of targets(call)) {
    const into = found(call, to), goal = into && isFolder(call, into) ? `${into}\\${nameOf(key)}` : to
    if (move && found(call, goal)) call.fail('Cannot create a file when that file already exists.')
    if (goal.toLowerCase().startsWith(`${key.toLowerCase()}\\`)) call.fail('A folder cannot go inside itself.')
    const inner = below(call, key)
    if (call.whatIf) { call.print(`What if: Performing the operation "${move ? 'Move' : 'Copy'} ${isFolder(call, key) ? 'Directory' : 'File'}" on target "Item: ${key} Destination: ${goal}".`); continue }
    const made = make(call, goal, disk(call)[key].content)
    // Copy-Item takes what is inside a folder only with -Recurse.
    if (move || 'recurse' in call.named) for (const k of inner) disk(call)[`${made}${k.slice(key.length)}`] = { ...disk(call)[k] }
    if (move) for (const k of [...inner, key]) delete disk(call)[k]
  }
}

/** The nouns whose commands are all listed here, so that Get-Command never shows a part as the whole. */
const known: Record<string, string[]> = {
  ChildItem: ['Get'], Content: ['Add', 'Clear', 'Get', 'Set'], Item: ['Clear', 'Copy', 'Get', 'Invoke', 'Move', 'New', 'Remove', 'Rename', 'Set'],
  ItemProperty: ['Clear', 'Copy', 'Get', 'Move', 'New', 'Remove', 'Rename', 'Set'], Location: ['Get', 'Pop', 'Push', 'Set'],
  Variable: ['Clear', 'Get', 'New', 'Remove', 'Set'], LocalUser: ['Disable', 'Enable', 'Get', 'New', 'Remove', 'Rename', 'Set'],
}

const examples = `
NAME
    Get-Content
    
SYNOPSIS
    Gets the content of the item at the specified location.
    
    
    --------- Example 1: Get the content of a text file ---------
    
    This example gets the content of a file in the current directory. The \`LineNumbers.txt\` file
    has 100 lines in the format, **This is Line X** and is used in several examples.
    
    \`\`\`powershell
    1..100 | ForEach-Object { Add-Content -Path .\\LineNumbers.txt -Value "This is line $_." }
    Get-Content -Path .\\LineNumbers.txt
    \`\`\`
    
(The practice PC shows only the first example. Your own computer shows them all.)
`.trim()

const members = `
CodeProperty|LinkType,Mode,Target
Method|AppendText,CopyTo,Create,CreateObjRef,CreateText,Decrypt,Delete,Encrypt,Equals,GetAccessControl,GetHashCode,GetLifetimeService,GetObjectData,GetType,InitializeLifetimeService,MoveTo,Open,OpenRead,OpenText,OpenWrite,Refresh,Replace,SetAccessControl,ToString
NoteProperty|PSChildName,PSDrive,PSIsContainer,PSParentPath,PSPath,PSProvider
Property|Attributes,CreationTime,CreationTimeUtc,Directory,DirectoryName,Exists,Extension,FullName,IsReadOnly,LastAccessTime,LastAccessTimeUtc,LastWriteTime,LastWriteTimeUtc,Length,Name
ScriptProperty|BaseName,VersionInfo
`
/** Get-Member's names and kinds for a file. The real list also has a column of definitions. */
export function memberTable(o?: Obj): Obj[] | undefined {
  if (o?.kind !== 'File' && o?.kind !== 'Folder') return undefined
  const heading = `   TypeName: System.IO.${o.kind === 'File' ? 'FileInfo' : 'DirectoryInfo'}`
  return members.trim().split('\n').flatMap((line) => {
    const [type, names] = line.split('|')
    return names.split(',').filter((n) => o.kind === 'File' || !/^(Length|IsReadOnly|DirectoryName|Directory|AppendText|CopyTo|CreateText|Decrypt|Encrypt|Open|OpenRead|OpenText|OpenWrite|Replace)$/.test(n))
      .map((n): Obj => ({ kind: 'Member', ref: n, heading, view: ['Name', 'MemberType'], widths: [25, 14], props: { Name: n, MemberType: type } }))
  })
}

const file = (name: string, params: string[], switches: string[], does: string, run: Cmdlet['run'], use = name): Cmdlet => ({ name, params, switches, use, does, run })

export const fileCommands: Cmdlet[] = [
  file('Set-Location', ['path'], [], 'Goes into a folder. cd .. goes up one.', (call) => {
    const path = full(call, text(call.named.path ?? MY_HOME)), key = found(call, path)
    if (!key || !isFolder(call, key)) missing(call, path)
    call.server.pc!.cwd = written(key!).replace(/(?<!:)\\$/, '')
  }, 'cd <folder>'),
  file('Get-Location', [], [], 'Shows the folder you are in.', (call) => [{ kind: 'PathInfo', ref: call.server.pc!.cwd, view: ['Path'], props: { Path: call.server.pc!.cwd } }]),
  file('Get-ChildItem', ['path', 'filter'], ['recurse', 'file', 'directory', 'force', 'name'], 'Lists what a folder holds.', (call) => {
    const given = text(call.named.path ?? call.server.pc!.cwd)
    const path = full(call, given), fits = wildcard(text(call.named.filter) || '*')
    const wild = /[*?]/.test(path) ? wildcard(nameOf(path)) : undefined
    const root = found(call, wild ? parent(path) : path) ?? missing(call, path)
    if (!isFolder(call, root)) return [item(call, root)]
    const walk = (folder: string): string[] => {
      const all = children(call, folder), folders = all.filter((k) => isFolder(call, k)), files = all.filter((k) => !isFolder(call, k))
      return [...folders, ...files, ...('recurse' in call.named ? folders.flatMap(walk) : [])]
    }
    const keys = walk(root).filter((k) => fits.test(nameOf(k)) && (!wild || wild.test(nameOf(k)))
      && !('file' in call.named && isFolder(call, k)) && !('directory' in call.named && !isFolder(call, k)))
    if ('name' in call.named) return keys.map((k) => ({ kind: 'Text', ref: k.slice(root.length + 1), props: {} }))
    return keys.map((k) => item(call, k))
  }, 'Get-ChildItem <folder>'),
  file('Get-Item', ['path'], ['force'], 'Gets one file or folder.', (call) => targets(call).map((k) => item(call, k)), 'Get-Item <path>'),
  file('New-Item', ['path', 'name', 'itemtype', 'value'], ['force'], 'Makes a file or a folder.', (call) => {
    const base = text(call.named.path ?? call.server.pc!.cwd)
    const target = call.named.name === undefined ? base : `${base.replace(/\\$/, '')}\\${text(call.named.name)}`
    if (/^dir/i.test(text(call.named.itemtype))) return folderAt(call, target)
    const path = full(call, target)
    if (found(call, path) && !('force' in call.named)) call.fail(`The file '${found(call, path)}' already exists.`)
    return [item(call, make(call, path, text(call.named.value ?? '')))]
  }, 'New-Item <path> -ItemType File'),
  file('mkdir', ['path'], [], 'Makes a folder.', (call) => folderAt(call, call.named.path), 'mkdir <path>'),
  file('Set-Content', ['path', 'value'], ['nonewline', 'force'], 'Writes a file, replacing what it held.', (call) => write(call, false), 'Set-Content <file> -Value <text>'),
  file('Add-Content', ['path', 'value'], ['nonewline', 'force'], 'Adds to the end of a file.', (call) => write(call, true), 'Add-Content <file> -Value <text>'),
  file('Clear-Content', ['path'], [], 'Empties a file.', (call) => { for (const k of targets(call)) if (!call.whatIf) disk(call)[k] = { content: '', at: NOW } }, 'Clear-Content <file>'),
  file('Get-Content', ['path', 'totalcount', 'tail'], ['raw'], 'Reads a file.', (call) => {
    let lines = targets(call).flatMap((k) => readFile(call, k))
    if ('totalcount' in call.named) lines = lines.slice(0, Number(text(call.named.totalcount)))
    if ('tail' in call.named) lines = lines.slice(-Number(text(call.named.tail)))
    return lines.map((line) => ({ kind: 'Text', ref: line, props: { Length: line.length } }))
  }, 'Get-Content <file>'),
  file('Remove-Item', ['path'], ['recurse', 'force'], 'Deletes a file or a folder. -WhatIf shows what would go.', (call) => {
    for (const k of targets(call)) remove(call, k)
    // Each target has printed its own "What if" line.
    call.whatIf = false
  }, 'Remove-Item <path>'),
  file('Copy-Item', ['path', 'destination'], ['recurse', 'force'], 'Copies a file or a folder.', (call) => { copy(call, false); call.whatIf = false }, 'Copy-Item <path> <destination>'),
  file('Move-Item', ['path', 'destination'], ['force'], 'Moves a file or a folder.', (call) => { copy(call, true); call.whatIf = false }, 'Move-Item <path> <destination>'),
  file('Rename-Item', ['path', 'newname'], ['force'], 'Gives a file or a folder another name.', (call) => {
    const [key] = targets(call), name = text(call.named.newname ?? call.fail('Give -NewName.'))
    if (name.includes('\\')) call.fail('Cannot rename the specified target, because it represents a path or device name.')
    call.named.destination = `${parent(key)}\\${name}`
    copy(call, true)
    call.whatIf = false
  }, 'Rename-Item <path> <new name>'),
  file('Test-Path', ['path'], [], 'Says whether a file or folder is there.', (call) => [{ kind: 'Text', ref: found(call, full(call, text(call.named.path))) ? 'True' : 'False', props: {} }], 'Test-Path <path>'),
  file('Get-Command', ['name', 'verb', 'noun'], [], 'Finds commands by verb or noun.', (call) => {
    const noun = text(call.named.noun ?? ''), verb = text(call.named.verb ?? '*') || '*'
    if (!noun) call.fail('Here Get-Command needs -Noun, for example Get-Command -Noun Content. Your own PC also finds by name and verb.')
    const fits = wildcard(noun), verbs = wildcard(verb)
    const nouns = Object.keys(known).filter((n) => fits.test(n))
    if (!nouns.length) call.fail(`The practice PC does not list the commands for '${noun}'. It does for: ${Object.keys(known).join(', ')}.`)
    return nouns.flatMap((n) => known[n].filter((v) => verbs.test(v)).map((v) => `${v}-${n}`)).sort()
      .map((name): Obj => ({ kind: 'Command', ref: name, view: ['CommandType', 'Name'], right: ['CommandType'], headRight: ['CommandType'], widths: [11], props: { CommandType: 'Cmdlet', Name: name } }))
  }, 'Get-Command -Noun <noun>'),
  file('Get-Help', ['name'], ['examples'], 'Shows the help of a command.', (call) => {
    if (text(call.named.name).toLowerCase() !== 'get-content' || !('examples' in call.named)) call.fail('Only Get-Help Get-Content -Examples is simulated. Type man for the commands here.')
    call.print('', ...examples.split('\n'), '')
  }, 'Get-Help Get-Content -Examples'),
  file('Write-Output', ['inputobject'], [], 'Prints a value.', (call) => [call.named.inputobject ?? ''].flat().map((v) => ({ kind: 'Text', ref: text(v), props: {} }))),
  file('Write-Host', ['object'], [], 'Writes text to the screen.', (call) => { call.print([call.named.object ?? ''].flat().map(text).join(' ')) }),
]
