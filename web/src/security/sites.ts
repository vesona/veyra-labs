/** The web sites on the practice servers, and what somebody gets who opens one. */
import { settings, within, type Machine } from './machine'
import { nginxSays } from './nginx'
import { parcelineSays } from './parceline'
import { redisAnswers } from './redis'
import { NGINX } from './services'
import { connect, reaches, serverAt, type World } from './world'

export type Visit = { from: string; to: Machine; port?: number; path?: string; method?: string; token?: string }
export type Page = { status: number; server: string; body: string }
export const SHOP = '/etc/marlow/shop.conf'

export function visit(w: World, { from, to, port = 443, path = '/', method = 'GET', token }: Visit): Page | 'late' | 'refused' {
  const way = connect(w, from, to, port)
  if (typeof way !== 'object') return way
  if (way.service === 'apache2') return shop(w, to)
  if (way.service === 'parceline') return { server: 'parceline', ...parcelineSays(w, { path, method, token }) }
  if (way.service === 'nginx') {
    const page = (status: number, body: string): Page => ({ status, server: 'nginx', body })
    const says = nginxSays(to.services.nginx.live[NGINX], from, path, within)
    if (typeof says === 'number') return page(says, `<h1>${says}</h1>`)
    // nginx passes the request on from the server itself.
    const behind = connect(w, '127.0.0.1', to, says.port)
    return typeof behind === 'object' && behind.service === 'parceline' ? { server: 'nginx', ...parcelineSays(w, { path, method, token }) } : page(502, '<h1>502 Bad Gateway</h1>')
  }
  return 'refused'
}

/** Marlow Prints' shop needs its baskets in Redis and its orders in the database. */
function shop(w: World, web: Machine): Page {
  const page = (status: number, text: string): Page => ({ status, server: 'Apache/2.4.58 (Ubuntu)', body: `<h1>Marlow Prints</h1>\n<p>${text}</p>` })
  const found = /^redis:\/\/(?:\w*:([^@]*)@)?([^:/]+)/.exec(settings(web.files[SHOP]?.text).redis_url ?? ''), cache = found && serverAt(w, found[2]), db = serverAt(w, 'db-1')
  // Without a password in the address, none is sent.
  if (!cache || redisAnswers(w, cache, web.ip, found[1] && decodeURIComponent(found[1])) !== 'ok') return page(500, 'The basket is not available. Please try again later.')
  return db && reaches(w, web.ip, db, 5432) ? page(200, 'Your photos, printed. Basket ready.') : page(500, 'Orders are not available. Please try again later.')
}
