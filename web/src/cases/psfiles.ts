/** The file commands of the clinic server's PowerShell window, on the same disk the Files window shows. */
import { wildcard, type Args } from '../site/psline'
import { children, create, entry, find, freeName, full, isFolder, join, nameOf, parent, remove, transfer, write, type Change } from '../site/disk'
import type { Site } from '../site/model'

/** `rows` is what a pipe can sort and filter, and `lines` the text of a file, when the command gives either. */
export type FileResult = { site: Site; out: string[]; cwd?: string; rows?: [string, string][][]; lines?: string[] }

export const fileAliases: Record<string, string> = {
  cd: 'set-location', chdir: 'set-location', sl: 'set-location', pwd: 'get-location', gl: 'get-location', cat: 'get-content', type: 'get-content', gc: 'get-content',
  ren: 'rename-item', rni: 'rename-item', copy: 'copy-item', cp: 'copy-item', cpi: 'copy-item', move: 'move-item', mv: 'move-item', mi: 'move-item', ni: 'new-item', sc: 'set-content', ac: 'add-content',
}

export const fileParams: Record<string, [string[], string[]?]> = {
  'get-childitem': [['path', 'filter'], ['recurse', 'file', 'directory']],
  'set-location': [['path']],
  'get-location': [[]],
  'test-path': [['path']],
  'get-content': [['path', 'tail', 'totalcount']],
  'set-content': [['path', 'value']],
  'add-content': [['path', 'value']],
  'new-item': [['path', 'name', 'itemtype', 'value'], ['force']],
  mkdir: [['path']],
  md: [['path']],
  'rename-item': [['path', 'newname']],
  'copy-item': [['path', 'destination'], ['recurse', 'force']],
  'move-item': [['path', 'destination'], ['force']],
  'remove-item': [['path'], ['recurse', 'force']],
}

export const fileTitles = ['Get-ChildItem', 'Set-Location', 'Get-Location', 'Test-Path', 'Get-Content', 'Set-Content', 'Add-Content', 'New-Item', 'Rename-Item', 'Copy-Item', 'Move-Item', 'Remove-Item']

const listing = (site: Site, folder: string, wanted: (path: string) => boolean = () => true) => {
  const rows = children(site, 'server', folder).filter(wanted).map((p) => {
    const e = entry(site, 'server', p)!
    return isFolder(e) ? `d-----  ${''.padStart(8)}  ${nameOf(p)}` : `-a----  ${String(e.text.length).padStart(8)}  ${nameOf(p)}`
  })
  return rows.length ? ['', `    Directory: ${folder}`, '', 'Mode      Length  Name', '----      ------  ----', ...rows, ''] : []
}

/** A folder's entries, and with -Recurse those below it, each folder's listed under its own heading. */
function listed(site: Site, folder: string, named: Args['named']): FileResult {
  const fits = (p: string) => {
    const dir = isFolder(entry(site, 'server', p))
    return !('file' in named && dir) && !('directory' in named && !dir) && (!named.filter || wildcard(named.filter).test(nameOf(p)))
  }
  const folders = (at: string): string[] => [at, ...('recurse' in named ? children(site, 'server', at).filter((p) => isFolder(entry(site, 'server', p))).flatMap(folders) : [])]
  const all = folders(folder)
  const rows = all.flatMap((at) => children(site, 'server', at).filter(fits)).map((p): [string, string][] => {
    const e = entry(site, 'server', p)!
    return [['Mode', isFolder(e) ? 'd-----' : '-a----'], ['Length', isFolder(e) ? '' : String(e.text.length)], ['Name', nameOf(p)], ['FullName', p]]
  })
  return { site, out: all.flatMap((at) => listing(site, at, fits)), rows }
}

/**
 * Copy-Item. A file replaces the one of its name. A folder without -Recurse is only its own empty folder, and one that
 * is there already is filled again, with a complaint unless -Force is given.
 */
function copied(site: Site, real: string, to: string, recurse: boolean, force: boolean, fail: (...out: string[]) => FileResult): FileResult {
  const into = isFolder(entry(site, 'server', to))
  const target = into ? join(to, to.toLowerCase() === parent(real).toLowerCase() ? freeName(site, 'server', to, nameOf(real)) : nameOf(real)) : to
  const e = entry(site, 'server', real)!
  if (target.toLowerCase() === real.toLowerCase()) return fail(`Cannot overwrite the item ${real} with itself.`)
  if (!isFolder(e)) {
    const made = write(site, 'server', target, e.text)
    return 'error' in made ? fail(made.error) : { site: made.site, out: [] }
  }
  if (target.toLowerCase().startsWith(`${real.toLowerCase()}\\`)) return fail('The destination folder is a subfolder of the source folder.')
  const there = find(site, 'server', target)
  const made = there === undefined ? create(site, 'server', target, { dir: true }) : { site }
  if ('error' in made) return fail(made.error)
  let now: FileResult = { site: made.site, out: there === undefined || force ? [] : fail(`An item with the specified name ${target} already exists.`).out }
  if (recurse) for (const p of children(site, 'server', real)) {
    const next = copied(now.site, p, join(target, nameOf(p)), true, true, fail)
    // A folder of that name was already looked into, so it must not be put inside itself.
    now = { site: next.site, out: [...now.out, ...next.out] }
  }
  return now
}

/** One file command, run in the folder `cwd`. `fail` words an error as that command's. */
export function fileCommand(site: Site, name: string, { named, loose }: Args, cwd: string, fail: (...out: string[]) => FileResult): FileResult {
  const same: FileResult = { site, out: [] }
  const say = (...out: string[]): FileResult => ({ site, out })
  const done = (change: Change): FileResult => 'error' in change ? fail(change.error) : { site: change.site, out: [] }
  const given = named.path ?? loose[0]
  const path = given === undefined ? cwd : full(given, cwd)
  const real = find(site, 'server', path)
  const missing = () => fail(`Cannot find path '${path}' because it does not exist.`)

  if (name === 'get-location') return say('', 'Path', '----', cwd, '')
  if (name === 'set-location') {
    if (real === undefined || !isFolder(entry(site, 'server', real))) return missing()
    return { ...same, cwd: real }
  }
  if (name === 'test-path') return say(real === undefined ? 'False' : 'True')
  if (name === 'get-childitem') {
    if (real === undefined) return missing()
    return isFolder(entry(site, 'server', real)) ? listed(site, real, named) : say(...listing(site, parent(real)).filter((l, i) => i < 5 || l.endsWith(`  ${nameOf(real)}`)))
  }
  if (name === 'get-content') {
    if (given === undefined) return fail('Name the file: Get-Content <path>')
    if (real === undefined) return missing()
    const e = entry(site, 'server', real)!
    if (isFolder(e)) return fail(`Access to the path '${real}' is denied.`)
    if (/\.docx$/i.test(real)) return fail('This is a Word document, not plain text, and no program on this server opens it.')
    let lines = e.text.replace(/\n$/, '').split('\n')
    if (named.totalcount) lines = lines.slice(0, Number(named.totalcount) || 0)
    if (named.tail) lines = lines.slice(Math.max(0, lines.length - (Number(named.tail) || 0)))
    return { site, out: lines, lines }
  }
  if (name === 'set-content' || name === 'add-content') {
    const value = named.value ?? loose[named.path === undefined ? 1 : 0]
    if (given === undefined || value === undefined) return fail('Say which file and what: -Path <file> -Value "text"')
    const had = entry(site, 'server', path)
    return done(write(site, 'server', path, `${name === 'add-content' && had && !isFolder(had) ? had.text : ''}${value}\n`))
  }
  if (name === 'new-item' || name === 'mkdir' || name === 'md') {
    if (given === undefined && !named.name) return fail('Give the path: New-Item <path> -ItemType File (or Directory)')
    const at = named.name ? join(path, named.name) : path
    const folder = name !== 'new-item' || /^dir/i.test(named.itemtype ?? '')
    const change = create(site, 'server', at, folder ? { dir: true } : { text: named.value ?? '' })
    return 'error' in change ? fail(change.error) : { site: change.site, out: listing(change.site, find(change.site, 'server', parent(at))!).filter((l, i) => i < 5 || l.endsWith(`  ${nameOf(at)}`)) }
  }
  if (given === undefined) return fail('Name the file or folder.')
  // C:\Stock\* is everything in the folder, not the folder.
  if (name === 'copy-item' && nameOf(path) === '*' && find(site, 'server', parent(path)) !== undefined) {
    const to = named.destination ?? loose[named.path === undefined ? 1 : 0]
    if (!to) return fail('Say where to with -Destination.')
    return children(site, 'server', parent(path)).reduce<FileResult>((now, p) => {
      const next = copied(now.site, p, full(to, cwd), 'recurse' in named, 'force' in named, fail)
      return { site: next.site, out: [...now.out, ...next.out] }
    }, same)
  }
  if (real === undefined) return missing()
  if (name === 'rename-item') {
    const to = named.newname ?? loose[named.path === undefined ? 1 : 0]
    if (!to) return fail('Give the new name with -NewName.')
    return done(transfer(site, 'server', real, join(parent(real), to), true))
  }
  if (name === 'copy-item' || name === 'move-item') {
    const to = named.destination ?? loose[named.path === undefined ? 1 : 0]
    if (!to) return fail('Say where to with -Destination.')
    let target = full(to, cwd)
    if (name === 'copy-item') return copied(site, real, target, 'recurse' in named, 'force' in named, fail)
    // Into a folder keeps the name; anything else is the new name.
    if (isFolder(entry(site, 'server', target))) target = join(target, nameOf(real))
    return done(transfer(site, 'server', real, target, true))
  }
  const e = entry(site, 'server', real)
  if (isFolder(e) && children(site, 'server', real).length && !('recurse' in named)) return fail(`The folder ${real} is not empty. Add -Recurse to delete it and all it holds.`)
  if (cwd.toLowerCase() === real.toLowerCase() || cwd.toLowerCase().startsWith(`${real.toLowerCase()}\\`)) return fail(`Cannot remove the item at '${real}' because it is in use.`)
  return done(remove(site, 'server', real))
}
