// The local port a tool listens on runs whatever it is sent, and a web page can send to 127.0.0.1. So each start makes
// a key in the tool's own folder, and only a caller that can read it is heard.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const file = (folder) => join(folder, 'door-key')

/** For the listening side: makes the key and returns a check for each request. */
export function guard(folder, port) {
  const key = randomBytes(32).toString('hex')
  mkdirSync(folder, { recursive: true })
  // Made again, so it is this account's alone even if an older file was not.
  rmSync(file(folder), { force: true })
  writeFileSync(file(folder), key, { mode: 0o600 })
  return (request) => {
    const given = Buffer.from(String(request.headers['x-door-key'] ?? ''))
    // A browser always names the page a POST comes from, and a name that only points here shows in Host.
    return request.method === 'POST' && request.headers.origin === undefined && request.headers.host === `127.0.0.1:${port}`
      && given.length === key.length && timingSafeEqual(given, Buffer.from(key))
  }
}

/** For the calling side. */
export function keyHeader(folder) {
  try { return { 'x-door-key': readFileSync(file(folder), 'utf8') } } catch { return {} }
}
