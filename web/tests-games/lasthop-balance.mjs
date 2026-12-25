// How each automatic player does: node tests-games/lasthop-balance.mjs [runs]
import { play, PLANS } from '../src/games/lasthop/bots.ts'
import { score } from '../src/games/lasthop/sim.ts'

const runs = Number(process.argv[2] ?? 10)
for (const plan of PLANS) {
  const all = Array.from({ length: runs }, (_, seed) => play(plan, seed + 1))
  const mean = (read) => Math.round(all.reduce((a, r) => a + read(r), 0) / runs)
  console.log(plan.name.padEnd(20), `won ${all.filter((r) => r.state === 'won').length}/${runs}`, `waves ${mean((r) => r.wave)}`,
    `integrity ${mean((r) => r.integrity)}`, `minutes ${(mean((r) => r.time) / 60).toFixed(1)}`, `score ${mean(score)}`,
    `left ${mean((r) => r.credits)} income ${mean((r) => r.earned)} kills ${mean((r) => r.kills)}`)
}
