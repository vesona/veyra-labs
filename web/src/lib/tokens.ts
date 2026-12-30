// Token numbers in words. They are the AI server's own, and no price is worked out from them.
export type Tokens = { sent: number; cached: number; received: number; silent: number }

/** `asked` is how many requests the numbers cover, `silent` how many of them the server gave no numbers for. */
export function tokenLine(what: string, tokens: Tokens, asked: number) {
  if (tokens.silent >= asked) return `${what}: your AI server did not report token numbers.`
  const n = (value: number) => value.toLocaleString('en-US')
  const cached = tokens.cached > 0 ? ` (${n(tokens.cached)} from its cache)` : ''
  const missing = tokens.silent > 0 ? ` ${n(tokens.silent)} came without numbers.` : ''
  return `${what}: ${n(tokens.sent)} tokens sent${cached}, ${n(tokens.received)} received.${missing}`
}

/** The same in a few characters, for under a chat: 22.7k sent, 294 received. */
export function tokensShort(tokens: Tokens, asked: number) {
  if (tokens.silent >= asked) return 'No token numbers from this server'
  const n = (value: number) => value < 10_000 ? value.toLocaleString('en-US') : `${(value / 1000).toFixed(1)}k`
  return `${n(tokens.sent)} tokens sent, ${n(tokens.received)} received`
}
