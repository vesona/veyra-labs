import { useEffect, useState } from 'react'
import { still } from './visuals'
import './questionPicture.css'

/**
 * What a question is about, drawn: the folders a cd goes through, the permission bits, what gets through. The server says
 * what to draw (Questions/pictures.txt). Before the answer only a walk's start is given.
 */
export default function QuestionPicture({ spec }: { spec: string }) {
  const kind = spec.slice(0, spec.indexOf(' ')), rest = spec.slice(kind.length + 1)
  const [a, b] = rest.split(' ')
  return (
    <figure className="picture cue-after">
      {kind === 'path' && <Walk from={a} to={b} />}
      {kind === 'new' && <Added under={a} added={b} />}
      {kind === 'mode' && <Mode octal={a} />}
      {kind === 'flow' && <Flow rows={rest.split(';')} />}
    </figure>
  )
}

const parts = (path: string) => path.split('/').filter(Boolean)

/** Each folder on the way of a cd, the start first. */
function steps(from: string, to: string) {
  let here = to.startsWith('/') ? [] : parts(from)
  const all = [parts(from), ...(to.startsWith('/') ? [here] : [])]
  for (const part of parts(to)) {
    here = part === '..' ? here.slice(0, -1) : part === '.' ? here : [...here, part]
    all.push(here)
  }
  return all.map((folder) => '/' + folder.join('/'))
}

type Folder = { path: string; name: string; depth: number }

/** The folders needed to show these paths, each under its parent. */
function tree(paths: string[]): Folder[] {
  const all = new Set(['/'])
  for (const path of paths) parts(path).forEach((_, i, names) => all.add('/' + names.slice(0, i + 1).join('/')))
  return [...all].sort().map((path) => ({ path, name: path === '/' ? '/' : parts(path).at(-1)! + '/', depth: parts(path).length }))
}

function Tree({ folders, mark }: { folders: Folder[]; mark: (folder: Folder) => { here?: boolean; added?: number; tag?: string } }) {
  return (
    <ul className="tree">
      {folders.map((folder, row) => {
        const { here, added, tag } = mark(folder)
        // How many rows up its parent is, so that the line from it reaches past a sister listed first.
        const up = row - folders.findLastIndex((other, i) => i < row && other.depth === folder.depth - 1)
        return (
          <li key={folder.path} className={added === undefined ? undefined : 'cue-after'} data-added={added !== undefined || undefined} data-here={here || undefined}
            style={{ '--depth': folder.depth, '--up': up, '--i': added === undefined ? 0 : added + 2 } as React.CSSProperties}>
            <span>{folder.name}</span>{tag && <b>{tag}</b>}
          </li>
        )
      })}
    </ul>
  )
}

function Walk({ from, to }: { from: string; to?: string }) {
  const way = to ? steps(from, to) : [from]
  const [at, setAt] = useState(() => (still() ? way.length - 1 : 0))
  useEffect(() => {
    if (at >= way.length - 1) return
    const timer = window.setTimeout(() => setAt(at + 1), at ? 560 : 420)
    return () => window.clearTimeout(timer)
  }, [at, way.length])
  const reached = way.slice(0, at + 1)
  return (
    <>
      <Tree folders={tree(reached)} mark={(f) => ({ here: f.path === way[at], tag: f.path === way[at] ? 'you are here' : to && f.path === from ? 'you started here' : undefined })} />
      {to && (
        <figcaption>
          {parts(to).map((part, i) => <span key={i} data-on={at > i || undefined}><code>{part}</code> {part === '..' ? 'goes up one' : `goes into ${part}`}</span>)}
        </figcaption>
      )}
    </>
  )
}

function Added({ under, added }: { under: string; added: string }) {
  const last = `${under}/${added}`
  return (
    <>
      <Tree folders={tree([last])} mark={(f) => (f.depth > parts(under).length ? { added: f.depth - parts(under).length - 1, tag: 'new' } : {})} />
      <figcaption><span>Under <code>{under}</code></span></figcaption>
    </>
  )
}

function Mode({ octal }: { octal: string }) {
  const special = octal.length > 3 ? Number(octal[0]) : 0
  const digits = [...octal.slice(-3)].map(Number)
  return (
    <>
      <div className="bits">
        {['Owner', 'Group', 'Others'].map((who, i) => (
          <div key={who} className="cue-after" style={{ '--i': i * 3 } as React.CSSProperties}>
            <strong>{who}</strong>
            <span role="img" aria-label={[digits[i] & 4 && 'read', digits[i] & 2 && 'write', digits[i] & 1 && 'execute'].filter(Boolean).join(', ') || 'nothing'}>
              {[['r', 4], ['w', 2], ['x', 1]].map(([letter, bit]) => <i key={letter} data-on={(digits[i] & Number(bit)) > 0 || undefined}>{digits[i] & Number(bit) ? letter : '-'}</i>)}
            </span>
            <small>{[4, 2, 1].filter((bit) => digits[i] & bit).join(' + ') || '0'}{(digits[i] & (digits[i] - 1)) !== 0 && ` = ${digits[i]}`}</small>
          </div>
        ))}
      </div>
      {special === 2 && <figcaption><span>The first <code>2</code> is setgid</span></figcaption>}
    </>
  )
}

function Flow({ rows }: { rows: string[] }) {
  return (
    <ul className="flow">
      {rows.map((row, i) => {
        const stops = row.trim().split(/ (->|-x) /)
        return (
          <li key={row} className="cue-after" style={{ '--i': i * 4 } as React.CSSProperties}>
            {stops.map((stop, j) => (j % 2
              ? <span key={j} className="link-run" data-blocked={stop === '-x' || undefined}><span className="sr-only">{stop === '-x' ? 'does not reach' : 'reaches'}</span>{stop === '-x' && <b aria-hidden>✕</b>}</span>
              : <code key={j}>{stop}</code>))}
          </li>
        )
      })}
    </ul>
  )
}
