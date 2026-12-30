/** Parceline, the made-up parcel program of one job: its accounts, its keys, and what it answers. */
import { bad, ok } from '../terminal/text'
import type { Program } from './work'
import type { World } from './world'

export type Account = { name: string; made: string; by: string }
export type Token = { id: string; account: string; made: string; use: string }
export type Parceline = { accounts: Account[]; tokens: Token[] }

export const PARCELS: Record<string, string> = { KC1042: 'Out for delivery in Leith', KC1043: 'Waiting at the depot' }
export const PARTNER = '198.51.100.77', PARTNER_TOKEN = 'lbl_7Hq2'

/** Versions before 4.2.1 let anybody do what an administrator may, on every address under /admin. */
export const weak = (w: World) => !w.machines['track-1'].packs.parceline.version.startsWith('4.2.1')

export type Request = { path: string; method: string; token?: string }
export function parcelineSays(w: World, r: Request): { status: number; body: string } {
  const app = w.parceline!, path = r.path.replace(/\?.*$/, '').replace(/\/{2,}/g, '/'), parcel = /^\/track\/(\w+)$/.exec(path)
  if (path === '/') return { status: 200, body: '<h1>Kestrel Couriers</h1>\n<p>Follow a parcel at /track/ and its number.</p>' }
  if (parcel) return PARCELS[parcel[1]] ? { status: 200, body: `<p>${parcel[1]}: ${PARCELS[parcel[1]]}</p>` } : { status: 404, body: '<p>There is no such parcel.</p>' }
  if (!/^\/admin(\/|$)/.test(path)) return { status: 404, body: '<p>Not found.</p>' }
  const known = app.tokens.some((t) => t.id === r.token), open = weak(w) || known
  if (path === '/admin' || path === '/admin/') return { status: 200, body: '<h1>Parceline</h1>\n<p>Sign in</p>' }
  if (!open) return { status: 401, body: '{"error":"sign in or send a key"}' }
  if (path === '/admin/api/users') return { status: 200, body: JSON.stringify(app.accounts.map((a) => a.name)) }
  if (path === '/admin/api/labels') return r.method === 'POST' ? { status: 201, body: '{"label":"KC1044"}' } : { status: 200, body: '{"labels":212}' }
  return { status: 404, body: '{"error":"not found"}' }
}

const cli: Program = {
  only: (m) => m.name === 'track-1',
  run: (w) => {
    if (!w.root) return bad('parceline: open /var/lib/parceline/parceline.db: permission denied')
    const app = w.session.world.parceline!, [kind, what = 'list', name] = w.words
    if (kind === '--version' || kind === 'version') return ok(`parceline ${w.m.packs.parceline.version}`)
    if (kind === 'users' && what === 'list') return ok(`${'NAME'.padEnd(16)} ${'MADE'.padEnd(18)} BY`, ...app.accounts.map((a) => `${a.name.padEnd(16)} ${a.made.padEnd(18)} ${a.by}`))
    if (kind === 'tokens' && what === 'list') return ok(`${'KEY'.padEnd(12)} ${'ACCOUNT'.padEnd(16)} ${'MADE'.padEnd(18)} LAST USED`, ...app.tokens.map((t) => `${t.id.padEnd(12)} ${t.account.padEnd(16)} ${t.made.padEnd(18)} ${t.use}`))
    if (kind === 'users' && what === 'remove') { const at = app.accounts.findIndex((a) => a.name === name); if (at < 0) return bad(`parceline: no account ${name ?? ''}`); app.accounts.splice(at, 1); return ok(`Removed the account ${name}. Keys are kept apart: see parceline tokens.`) }
    if (kind === 'tokens' && what === 'revoke') { const at = app.tokens.findIndex((t) => t.id === name); if (at < 0) return bad(`parceline: no key ${name ?? ''}`); app.tokens.splice(at, 1); return ok(`Revoked ${name}.`) }
    return bad('usage: parceline users [list | remove NAME]', '       parceline tokens [list | revoke KEY]', '       parceline version')
  },
}
export const parcelinePrograms: Record<string, Program> = { parceline: cli }
