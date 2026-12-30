/** The video wall while a scan is worked through: a column for each machine, and a line for each thing found on it. */
import { findings, type Scan } from './scan'

const SANS = '"Source Sans 3 Variable", sans-serif'
const machines = [['web01', 'client portal'], ['db01', 'its database'], ['STO-FS01', 'shared folders'], ['Copier', 'front office']]
const short: Record<string, string> = {
  smb1: 'SMB 1 is on', 'copier-old': 'No more updates', ssh: 'OpenSSH version', factory: 'Factory password', admin: 'Page open to the internet', library: 'Old library in use', database: 'Database open to all', time: 'Uptime shown',
}

/** Green is gone at the last scan, red is still there, and amber is explained or put off in writing. */
export function drawScan(g: CanvasRenderingContext2D, w: number, h: number, s: Scan) {
  const wide = w / 4
  g.fillStyle = '#ffb65c'
  g.font = `700 40px ${SANS}`
  g.fillText(s.scans ? `SCAN ${s.scans + 1}, today` : 'SCAN 1, this morning', 24, 44)
  g.fillStyle = '#8fa3b5'
  g.font = `500 28px ${SANS}`
  g.fillText('red: found    amber: explained in writing    green: gone', w / 2 + 24, 44, w / 2 - 48)
  machines.forEach(([name, what], i) => {
    const x = i * wide + 10
    g.fillStyle = '#0d1a28'
    g.fillRect(x, 84, wide - 20, h - 96)
    g.fillStyle = '#dbe6ef'
    g.font = `700 40px ${SANS}`
    g.fillText(name, x + 18, 122, wide - 56)
    g.fillStyle = '#8fa3b5'
    g.font = `500 28px ${SANS}`
    g.fillText(what, x + 18, 162, wide - 56)
    findings.filter((f) => f.machine === name).forEach((f, n) => {
      const y = 200 + n * 98, gone = !s.report[f.id], color = gone ? '#57d98a' : s.marks[f.id] || f.severity === 'Low' ? '#ffb65c' : '#ff6b57'
      g.fillStyle = '#152332'
      g.fillRect(x + 12, y, wide - 44, 86)
      g.fillStyle = color
      g.fillRect(x + 12, y, 10, 86)
      g.font = `600 30px ${SANS}`
      g.fillStyle = gone ? '#8fe0a8' : '#dbe6ef'
      g.fillText(short[f.id], x + 34, y + 28, wide - 80)
      g.font = `500 25px ${SANS}`
      g.fillStyle = color
      g.fillText(gone ? 'Gone' : s.marks[f.id]?.as === 'false' ? 'Marked as a false alarm' : s.marks[f.id] ? 'Accepted for now' : f.severity, x + 34, y + 62, wide - 80)
    })
  })
}
