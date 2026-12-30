/** Robocopy on the clinic server: copies a folder tree and, run again, only what changed. */
import { children, create, entry, find, full, isFolder, join, nameOf, parent, remove, write } from '../site/disk'
import { wildcard } from '../site/psline'
import type { Site } from '../site/model'

/** Switches that change nothing here, as the copy is always whole and never has to wait. */
const QUIET = /^\/(r|w|mt|log\+?|copy|dcopy|copyall|sec|z|b|zb|np|nfl|ndl|njh|njs|v|tee|xj|fft|j|unilog)(:.*)?$/i

export function robocopy(site: Site, words: string[], cwd: string): { site: Site; out: string[] } {
  const flags = words.filter((w) => w.startsWith('/')), given = words.filter((w) => !w.startsWith('/'))
  const has = (flag: string) => flags.some((f) => f.toLowerCase() === flag)
  const stop = (...out: string[]) => ({ site, out })
  const [from, to, ...names] = given
  if (!from || !to) return stop('Usage :: ROBOCOPY source destination [file [file]...] [options]')
  const odd = flags.find((f) => !QUIET.test(f) && !['/s', '/e', '/mir', '/purge', '/xo', '/l'].includes(f.toLowerCase()))
  if (odd) return stop(`ERROR : Invalid Parameter : "${odd}"`)
  const source = find(site, 'server', full(from, cwd)), target = full(to, cwd)
  if (source === undefined || !isFolder(entry(site, 'server', source))) return stop(`ERROR 2 (0x00000002) Accessing Source Directory ${full(from, cwd)}`, 'The system cannot find the file specified.')
  if (find(site, 'server', target.slice(0, 3)) === undefined) return stop(`ERROR 3 (0x00000003) Creating Destination Directory ${target}`, 'The system cannot find the path specified.')

  const deep = has('/s') || has('/e') || has('/mir'), empty = has('/e') || has('/mir'), purge = has('/mir') || has('/purge'), only = has('/l')
  const wanted = (path: string) => !names.length || names.some((n) => wildcard(n).test(nameOf(path)))
  const count = { files: 0, copied: 0, skipped: 0, extra: 0 }
  let next = site
  const change = (made: { site: Site } | { error: string }) => { if ('site' in made && !only) next = made.site }
  const folder = (path: string) => { if (find(next, 'server', path) === undefined) { if (path !== path.slice(0, 3)) folder(parent(path)); change(create(next, 'server', path, { dir: true })) } }
  const copy = (at: string, into: string) => {
    const inside = children(site, 'server', at), files = inside.filter((p) => !isFolder(entry(site, 'server', p)) && wanted(p)), folders = inside.filter((p) => isFolder(entry(site, 'server', p)))
    if (files.length || empty) folder(into)
    for (const file of files) {
      const e = entry(site, 'server', file) as { text: string }, there = entry(next, 'server', join(into, nameOf(file)))
      count.files++
      if (there && 'text' in there && there.text === e.text) { count.skipped++; continue }
      count.copied++
      change(write(next, 'server', join(into, nameOf(file)), e.text))
    }
    if (purge) for (const old of children(next, 'server', into)) if (!inside.some((p) => nameOf(p).toLowerCase() === nameOf(old).toLowerCase())) { count.extra++; change(remove(next, 'server', old)) }
    if (deep) for (const f of folders) copy(f, join(into, nameOf(f)))
  }
  copy(source, target)
  return { site: next, out: ['', '   ROBOCOPY     ::     Robust File Copy for Windows', '', `  Source : ${source}\\`, `    Dest : ${target}\\`, '',
    '               Total    Copied   Skipped    Extras', `   Files : ${[count.files, count.copied, count.skipped, count.extra].map((n) => String(n).padStart(7)).join('   ')}`, ...(only ? ['', '   /L : listed only, nothing was copied.'] : []), ''] }
}
