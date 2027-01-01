/** Folders, shares and their permissions: the SmbShare cmdlets and icacls. */
import { wildcard } from '../site/psline'
import { DOMAIN, PASSED_ON, findGroup, findUser, folderAcl, parentOf, reachOf, type Acl, type Right, type Server } from './model'
import { filesIn } from './machine'
import { certificates } from './web'
import { many, text, type Call, type Cmdlet, type Obj, type Value } from './shell'
import { systemPath, systemPaths } from './system'

const builtIn = ['Everyone', 'Authenticated Users', 'Users', 'Administrators', 'SYSTEM']
/** A name for a permission list, as it is kept: CORP\x, BUILTIN\x and the bare name all mean the same. */
export const principal = (server: Server, value: string) => {
  const name = value.replace(/^(corp|builtin|nt authority)\\/i, '')
  return builtIn.find((b) => b.toLowerCase() === name.toLowerCase()) ?? findGroup(server, name)?.name ?? findUser(server, name)?.sam
}
const who = (call: Call, value: Value) => principal(call.server, text(value)) ?? call.fail('No mapping between account names and security IDs was done.')

export const folderPath = (server: Server, path: string) => {
  const clean = path.replace(/\//g, '\\').replace(/(?<!:)\\+$/, '')
  return Object.keys(server.folders).find((f) => f.toLowerCase() === clean.toLowerCase())
}

const titled: Record<Right, string> = { read: 'Read', change: 'Change', full: 'Full' }
const full = (name: string) => (name === 'Everyone' ? name : ['Users', 'Administrators'].includes(name) ? `BUILTIN\\${name}` : ['SYSTEM', 'Authenticated Users'].includes(name) ? `NT AUTHORITY\\${name}` : `CORP\\${name}`)

const share = (call: Call) => {
  const name = text(call.named.name ?? call.loose[0] ?? call.input?.[0])
  const key = Object.keys(call.server.shares).find((s) => s.toLowerCase() === name.toLowerCase())
  return key ? { key, ...call.server.shares[key], it: call.server.shares[key] } : call.fail(`No MSFT_SMBShare objects found with property 'Name' equal to '${name}'.  Verify the value of the property and retry.`)
}
/** A share Windows made itself, such as C$. */
const builtInShare = (call: Call) => {
  const name = text(call.named.name ?? call.loose[0] ?? call.input?.[0]).toLowerCase()
  return hiddenShares().find((s) => s.ref.toLowerCase() === name)
}
/** Windows shows these three on a drive's share and does not let them be changed. */
const adminAccess = ['BUILTIN\\Administrators', 'BUILTIN\\Backup Operators', 'NT AUTHORITY\\INTERACTIVE']
const accessView = ['Name', 'ScopeName', 'AccountName', 'AccessControlType', 'AccessRight']
const accessRows = (name: string, acl: Acl): Obj[] => Object.entries(acl).map(([w, r]) => ({ kind: 'SmbAccess', ref: name, view: accessView, props: { Name: name, ScopeName: '*', AccountName: full(w), AccessControlType: 'Allow', AccessRight: titled[r] } }))
const shareObj = (name: string, path: string, abe: boolean, description = ''): Obj => ({ kind: 'SmbShare', ref: name, view: ['Name', 'ScopeName', 'Path', 'Description'], props: { Name: name, ScopeName: '*', Path: path, Description: description, FolderEnumerationMode: abe ? 'AccessBased' : 'Unrestricted' } })
/** The shares Windows makes by itself. */
const hiddenShares = () => [shareObj('ADMIN$', 'C:\\Windows', false, 'Remote Admin'), ...['C', 'D', 'E'].map((d) => shareObj(`${d}$`, `${d}:\\`, false, 'Default share')), shareObj('IPC$', '', false, 'Remote IPC'),
  // The two that a domain controller makes.
  shareObj('NETLOGON', `C:\\Windows\\SYSVOL\\sysvol\\${DOMAIN}\\SCRIPTS`, false, 'Logon server share'), shareObj('SYSVOL', 'C:\\Windows\\SYSVOL\\sysvol', false, 'Logon server share')]
const domainShareAccess: Record<string, [string, string][]> = {
  NETLOGON: [['Everyone', 'Read'], ['BUILTIN\\Administrators', 'Full']],
  SYSVOL: [['Everyone', 'Read'], ['BUILTIN\\Administrators', 'Full'], ['NT AUTHORITY\\Authenticated Users', 'Full']],
}

/** A folder as Get-ChildItem and New-Item list it. */
const folderObj = (path: string): Obj => ({
  kind: 'Folder', ref: path, view: ['Mode', 'LastWriteTime', 'Length', 'Name'], heading: `    Directory: ${parentOf(path)}`,
  props: { Mode: 'd-----', LastWriteTime: '12/29/2026   9:00 AM', Length: '', Name: path.slice(path.lastIndexOf('\\') + 1), FullName: path },
})
const enumeration = (call: Call, value: Value) => (/^accessbased$/i.test(text(value)) ? true : /^unrestricted$/i.test(text(value)) ? false : call.fail('-FolderEnumerationMode is AccessBased or Unrestricted.'))

function makeFolder(call: Call, raw: string): Obj[] {
  const path = raw.replace(/\//g, '\\').replace(/(?<!:)\\+$/, '').replace(/^d:/i, 'D:').replace(/^c:/i, 'C:')
  if (!/^[CD]:\\./.test(path)) call.fail('Give a full path on drive C: or D:, for example D:\\Shares\\HR.')
  if (folderPath(call.server, path)) call.fail(`An item with the specified name ${path} already exists.`)
  const parent = folderPath(call.server, parentOf(path)) ?? call.fail(`Could not find a part of the path '${path}'.`)
  const made = `${parent.replace(/\\$/, '')}\\${path.slice(path.lastIndexOf('\\') + 1)}`
  call.server.folders[made] = { inherit: true, acl: {} }
  return [folderObj(made)]
}

/** One icacls entry such as CORP\Group:(OI)(CI)M. */
const rightOf: Record<string, Right> = { f: 'full', m: 'change', rx: 'read', r: 'read' }
const letters: Record<Right, string> = { full: 'F', change: 'M', read: 'RX' }

function icacls(call: Call) {
  const words = call.loose.flatMap(many).map(text)
  const own = systemPath(words[0] ?? '')
  if (own) {
    if (words.length > 1) call.fail('This server does not simulate changing the permissions of Windows’ own folders. Nothing was changed.')
    call.print(...systemPaths[own].entries.map((entry, i) => `${i ? ' '.repeat(own.length) : own} ${entry}`), '', 'Successfully processed 1 files; Failed processing 0 files')
    return
  }
  const path = folderPath(call.server, words[0] ?? '')
  // icacls says this itself, without PowerShell's red name in front.
  if (!path) return call.print(`${words[0] ?? ''}: The system cannot find the file specified.`, 'Successfully processed 0 files; Failed processing 1 files')
  const folder = call.server.folders[path]
  let verb = ''
  if (words.length === 1) {
    const rows = Object.entries(folderAcl(call.server, path)).map(([w, r]) => `${full(w)}:${folder.acl[w] ? reachOf(folder, w) : `(I)${PASSED_ON}`}(${letters[r]})`)
    call.print(...rows.map((row, i) => `${i ? ' '.repeat(path.length) : path} ${row}`), '', 'Successfully processed 1 files; Failed processing 0 files')
    return
  }
  for (const word of words.slice(1)) {
    if (word.startsWith('/')) {
      verb = word.toLowerCase()
      const inheritance = /^\/inheritance:([erd])$/.exec(verb)?.[1]
      if (inheritance === 'e') folder.inherit = true
      // :d keeps a copy of what was inherited; :r drops it.
      else if (inheritance) {
        if (inheritance === 'd') folder.acl = { ...folderAcl(call.server, path) }
        folder.inherit = false
      } else if (!['/grant', '/grant:r', '/remove', '/remove:g', '/t', '/c', '/q'].includes(verb)) call.fail(`Invalid parameter "${word}".`)
      continue
    }
    if (verb.startsWith('/remove')) {
      const name = who(call, word)
      folder.acl = Object.fromEntries(Object.entries(folder.acl).filter(([w]) => w !== name))
      delete folder.reach?.[name]
      continue
    }
    const found = /^(.*?):((?:\((?:OI|CI|IO|NP)\))*)\(?(F|M|RX|R)\)?$/i.exec(word)
    if (!verb.startsWith('/grant') || !found) call.fail(`Invalid parameter "${word}". Grant as /grant "CORP\\GroupName:(OI)(CI)M". F is full control, M is modify, RX is read.`)
    const name = who(call, found![1]), right = rightOf[found![3].toLowerCase()], flags = found![2].toUpperCase()
    const order: Right[] = ['read', 'change', 'full']
    const had = verb === '/grant' ? folder.acl[name] : undefined
    // /grant adds to what is there, so an entry that already allows as much and passes it on stays as it is.
    if (had && order.indexOf(had) >= order.indexOf(right) && reachOf(folder, name) === PASSED_ON) continue
    folder.acl = { ...folder.acl, [name]: had && order.indexOf(had) > order.indexOf(right) ? had : right }
    folder.reach = { ...folder.reach, [name]: flags === '(CI)(OI)' ? PASSED_ON : flags }
  }
  call.print(`processed file: ${path}`, 'Successfully processed 1 files; Failed processing 0 files')
}

export const fileCmdlets: Cmdlet[] = [
  {
    name: 'New-Item', params: ['path', 'name', 'itemtype'], use: 'New-Item -Path <folder> -ItemType Directory', does: 'Makes a folder.',
    run(call) {
      if (!/^dir/i.test(text(call.named.itemtype))) call.fail('Only folders are made here: -ItemType Directory.')
      const base = text(call.named.path ?? call.loose[0])
      return makeFolder(call, call.named.name === undefined ? base : `${base.replace(/\\$/, '')}\\${text(call.named.name)}`)
    },
  },
  { name: 'mkdir', params: ['path'], use: 'mkdir <path>', does: 'Makes a folder.', run: (call) => makeFolder(call, text(call.named.path ?? call.loose[0])) },
  {
    name: 'Get-ChildItem', params: ['path', 'filter'], switches: ['recurse', 'file', 'force'], use: 'Get-ChildItem <path>', does: 'Lists what a folder holds. -File shows only files, -Recurse looks in the folders below too.',
    run(call) {
      const given = text(call.named.path ?? call.loose[0] ?? 'C:\\')
      if (/^cert:/i.test(given)) {
        if (!/^cert:\\localmachine\\my\\?$/i.test(given)) call.fail('Only Cert:\\LocalMachine\\My, the computer\u2019s own certificates, is simulated.')
        return certificates(call.server)
      }
      const own = filesIn(call.server, given, 'recurse' in call.named)
      const path = folderPath(call.server, given) ?? (own ? undefined : call.fail(`Cannot find path '${given}' because it does not exist.`))
      const folders = path && !('file' in call.named) ? Object.keys(call.server.folders).filter((f) => f !== path && parentOf(f) === path).map(folderObj) : []
      const fits = wildcard(text(call.named.filter) || '*')
      return [...folders, ...own ?? []].filter((o) => fits.test(text(o.props.Name as Value)))
    },
  },
  {
    name: 'New-SmbShare', params: ['name', 'path', 'fullaccess', 'changeaccess', 'readaccess', 'folderenumerationmode', 'description'], use: 'New-SmbShare -Name <name> -Path <folder>', does: 'Shares a folder. -ChangeAccess, -ReadAccess and -FullAccess say who; with none, Everyone may read.',
    run(call) {
      const name = text(call.named.name ?? call.loose[0])
      const path = folderPath(call.server, text(call.named.path ?? call.loose[1])) ?? call.fail('The system cannot find the file specified. Make the folder first.')
      if (!name) call.fail('Give -Name.')
      if (Object.keys(call.server.shares).some((s) => s.toLowerCase() === name.toLowerCase())) call.fail('The name has already been shared.')
      const acl: Acl = {}
      for (const [param, right] of [['readaccess', 'read'], ['changeaccess', 'change'], ['fullaccess', 'full']] as const) {
        for (const one of many(call.named[param])) acl[who(call, one)] = right
      }
      call.server.shares[name] = { path, access: Object.keys(acl).length ? acl : { Everyone: 'read' }, abe: 'folderenumerationmode' in call.named && enumeration(call, call.named.folderenumerationmode) }
      return [shareObj(name, path, call.server.shares[name].abe)]
    },
  },
  {
    name: 'Get-SmbShare', params: ['name'], use: 'Get-SmbShare', does: 'Lists the shared folders.',
    run(call) {
      const own = builtInShare(call)
      if (own) return [own]
      if (call.named.name !== undefined || call.loose.length) { const s = share(call); return [shareObj(s.key, s.path, s.abe)] }
      return [...hiddenShares(), ...Object.entries(call.server.shares).map(([n, s]) => shareObj(n, s.path, s.abe))]
    },
  },
  {
    name: 'Set-SmbShare', params: ['name', 'folderenumerationmode', 'description'], use: 'Set-SmbShare -Name <name> -FolderEnumerationMode AccessBased', does: 'Changes a share.',
    run(call) {
      const s = share(call)
      if ('folderenumerationmode' in call.named) s.it.abe = enumeration(call, call.named.folderenumerationmode)
    },
  },
  {
    name: 'Remove-SmbShare', params: ['name'], use: 'Remove-SmbShare -Name <name>', does: 'Stops sharing a folder. The files stay.',
    run(call) { delete call.server.shares[share(call).key] },
  },
  {
    name: 'Get-SmbShareAccess', params: ['name'], use: 'Get-SmbShareAccess <name>', does: 'Shows who may use a share.',
    run(call) {
      const own = builtInShare(call)
      const fixed = own && (domainShareAccess[own.ref] ?? (/^([a-z]|admin)\$$/i.test(own.ref) ? adminAccess.map((a): [string, string] => [a, 'Full']) : undefined))
      if (fixed) return fixed.map(([account, right]): Obj => ({ kind: 'SmbAccess', ref: own!.ref, view: accessView, props: { Name: own!.ref, ScopeName: '*', AccountName: account, AccessControlType: 'Allow', AccessRight: right } }))
      const s = share(call)
      return accessRows(s.key, s.access)
    },
  },
  ...(['Grant', 'Revoke'] as const).map((verb): Cmdlet => ({
    name: `${verb}-SmbShareAccess`, params: verb === 'Grant' ? ['name', 'accountname', 'accessright'] : ['name', 'accountname'], use: `${verb}-SmbShareAccess -Name <share> -AccountName <group>`, does: verb === 'Grant' ? 'Allows a group on a share: -AccessRight Read, Change or Full.' : 'Takes a group off a share.',
    run(call) {
      const s = share(call)
      const names = many(call.named.accountname).map((v) => who(call, v))
      if (!names.length) call.fail('Name the account with -AccountName.')
      for (const name of names) {
        if (verb === 'Revoke') delete s.it.access[name]
        else s.it.access[name] = (['read', 'change', 'full'] as Right[]).find((r) => r === text(call.named.accessright ?? 'full').toLowerCase()) ?? call.fail('-AccessRight is Read, Change or Full.')
      }
      return accessRows(s.key, s.it.access)
    },
  })),
  {
    name: 'Get-Acl', params: ['path'], use: 'Get-Acl <path> | Format-List Owner', does: 'Reads who owns a file or folder. icacls shows its permissions.',
    run(call): Obj[] {
      const given = text(call.named.path ?? call.loose[0])
      const own = systemPath(given)
      const path = own ?? folderPath(call.server, given) ?? call.fail(`Cannot find path '${given}' because it does not exist.`)
      const owner = own ? systemPaths[own].owner : 'BUILTIN\\Administrators'
      const access = own ? systemPaths[own].entries : Object.keys(folderAcl(call.server, path)).map(full)
      return [{ kind: 'Acl', ref: path, view: ['Path', 'Owner'], props: { Path: `Microsoft.PowerShell.Core\\FileSystem::${path}`, Owner: owner, Access: access } }]
    },
  },
  { name: 'icacls', params: [], use: 'icacls <folder>', does: 'Shows and changes a folder’s permissions: /grant, /remove, /inheritance:r or /inheritance:d.', run: icacls },
]
