// Last Hop alone, in a window of a given size: /bench/lasthop.html?w=900&h=600&light&wave=7
// `wave` lets an automatic player build and play up to that wave first.
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import LastHop from '../src/games/lasthop/LastHop'
import { player, PLANS } from '../src/games/lasthop/bots'
import { start, step } from '../src/games/lasthop/sim'

const asked = new URLSearchParams(location.search)
const light = { '--face': '#f7f9f8', '--face-alt': '#eaefee', '--face-line': '#d3dcda', '--ink-face': '#1a2422', '--dim-face': '#5b6a68', '--accent': '#2f7f73', '--accent-soft': '#d5e9e4', '--field': '#fff' }
const dark = { ...light, '--face': '#20282b', '--face-alt': '#283235', '--face-line': '#3b474a', '--ink-face': '#e8eeed', '--dim-face': '#9fb0ae', '--accent': '#4fae9e', '--accent-soft': '#26443f', '--field': '#161d1f', '--danger': '#e0685c' }
const colors = asked.has('light') ? light : dark

const wave = Number(asked.get('wave') ?? 0)
function upTo() {
  const run = start(3), turn = player(PLANS[0])
  // A little way into the wave, so that there is something to see.
  let since = 0
  while (run.state === 'playing' && since < 9) { turn(run); step(run); run.events.length = 0; if (run.wave >= wave) since += 1 / 30 }
  return run
}

function Bench() {
  const [away, setAway] = useState(false)
  return (
    <div style={{ ...colors, minHeight: '100vh', background: colors['--face-alt'], padding: 12, boxSizing: 'border-box', fontFamily: 'system-ui, sans-serif', color: colors['--ink-face'] }}>
      <button type="button" onClick={() => setAway(!away)}>{away ? 'Restore' : 'Minimize'}</button>
      <div inert={away} style={{ visibility: away ? 'hidden' : undefined, display: 'flex', flexDirection: 'column', width: Number(asked.get('w') ?? 1100), height: Number(asked.get('h') ?? 700), maxWidth: '100%', marginTop: 8, padding: 10, boxSizing: 'border-box', border: '1px solid var(--face-line)', borderRadius: 8, background: 'var(--face)' }}>
        <LastHop id="bench" from={wave ? upTo : undefined} />
      </div>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Bench />)
