/** `nft -a list ruleset`, read into its chains. */
export type Chain = { family: string; table: string; name: string; hook?: string; policy?: string; rules: { handle: number; text: string }[] }

export function chainsOf(listing: string): Chain[] {
  const chains: Chain[] = []
  let family = '', table = '', chain: Chain | undefined
  for (const line of listing.split('\n').map((l) => l.trim())) {
    let found
    if ((found = /^table\s+(\S+)\s+(\S+)\s*\{/.exec(line))) [, family, table] = found
    else if ((found = /^chain\s+(\S+)\s*\{/.exec(line))) chains.push(chain = { family, table, name: found[1], rules: [] })
    else if (line.startsWith('}')) chain = undefined
    else if (chain && (found = /^type .*?hook\s+(\S+)/.exec(line))) {
      chain.hook = found[1]
      chain.policy = /policy\s+(\w+)/.exec(line)?.[1] ?? 'accept'
    } else if (chain && (found = /^(.*?)\s*# handle (\d+)$/.exec(line))) chain.rules.push({ handle: +found[2], text: found[1] })
    else if (chain && /^policy\s/.test(line)) chain.policy = /policy\s+(\w+)/.exec(line)?.[1]
  }
  return chains
}
