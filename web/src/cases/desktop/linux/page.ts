/** What was typed as an address, and what `curl -i` answered. */
export function urlOf(typed: string) {
  const text = typed.trim()
  const url = /^https?:\/\//i.test(text) ? text : `http://${text}`
  return /^https?:\/\/[A-Za-z0-9.\-[\]:]+(\/[A-Za-z0-9._~%/?=&+-]*)?$/.test(url) ? url : undefined
}

export function pageOf(answer: string) {
  const text = answer.replace(/\r/g, '')
  const split = text.indexOf('\n\n')
  const headers = text.startsWith('HTTP/') && split >= 0 ? text.slice(0, split) : ''
  const body = headers ? text.slice(split + 2) : text
  return { status: headers.split('\n')[0] ?? '', headers, body, html: /content-type:\s*text\/html/i.test(headers) || /^\s*<(!doctype|html)/i.test(body) }
}

/** What a browser says when no page came, from how `curl` failed. */
export function unreached(url: string, exit: number, error: string) {
  const host = url.replace(/^https?:\/\//i, '').split(/[/?]/)[0].replace(/:\d+$/, '')
  if (exit === 6) return { why: `${host}’s address could not be found.`, code: 'ERR_NAME_NOT_RESOLVED' }
  if (exit === 28) return { why: `${host} took too long to respond.`, code: 'ERR_CONNECTION_TIMED_OUT' }
  if (exit === 7 && /refused/i.test(error)) return { why: `${host} refused to connect.`, code: 'ERR_CONNECTION_REFUSED' }
  return { why: error.trim() || `curl ended with code ${exit}.`, code: `curl ${exit}` }
}
