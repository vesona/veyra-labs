/** Short-lived drawings: tracers, hits, bursts, sparks and rising numbers. They are only for the eye. */
import { FOES, type Foe } from './level.ts'
import { FOE_COLORS, type Colors } from './draw.ts'
import type { Event } from './sim.ts'

type Bit = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; color: string }
type Line = { x: number; y: number; tx: number; ty: number; age: number; life: number; heavy: boolean }
type Ring = { x: number; y: number; age: number; life: number; size: number; color: string }
type Word = { x: number; y: number; age: number; life: number; text: string; color: string }

export function createEffects(calm = false) {
  // How each device is drawn just now: the way it faces and how it has grown or kicked.
  const poses = new Map<number, { aim: number; size: number }>()
  let passed = 0
  let bits: Bit[] = [], lines: Line[] = [], rings: Ring[] = [], words: Word[] = []

  const burst = (x: number, y: number, color: string, count: number, speed: number) => {
    for (let n = 0; n < (calm ? 0 : count) && bits.length < 300; n++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random())
      bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.25 + Math.random() * 0.3, size: 0.06 + Math.random() * 0.07, color })
    }
  }

  return {
    /** How hard the screen should shake, in tiles. */
    shake: 0,
    /** 1 just after the server is hit, fading to 0. */
    hurt: 0,

    pose(id: number, aim: number) {
      let p = poses.get(id)
      if (!p) poses.set(id, (p = { aim, size: calm ? 1 : 0.4 }))
      // The short way round.
      p.aim += Math.atan2(Math.sin(aim - p.aim), Math.cos(aim - p.aim)) * Math.min(1, passed * 18)
      p.size += (1 - p.size) * Math.min(1, passed * 14)
      return p
    },
    kick(id: number) {
      const p = poses.get(id)
      if (p && !calm) p.size = 0.86
    },
    clear() {
      poses.clear()
      bits = []
      lines = []
      rings = []
      words = []
      this.shake = this.hurt = 0
    },

    add(e: Event, colors: Colors) {
      if (e.is === 'shot') {
        this.kick(e.by)
        const heavy = e.kind === 'scanner'
        lines.push({ x: e.from.x, y: e.from.y, tx: e.to.x, ty: e.to.y, age: 0, life: heavy ? 0.22 : 0.1, heavy })
        burst(e.to.x, e.to.y, colors.accent, heavy ? 8 : 2, heavy ? 3 : 1.6)
        if (heavy) rings.push({ x: e.to.x, y: e.to.y, age: 0, life: 0.25, size: 0.6, color: colors.accent })
      } else if (e.is === 'kill') {
        const big = FOES[e.foe as Foe].size
        burst(e.at.x, e.at.y, FOE_COLORS[e.foe], Math.round(big * 30), 2.6)
        rings.push({ x: e.at.x, y: e.at.y, age: 0, life: 0.35, size: big * 2.2, color: FOE_COLORS[e.foe] })
        words.push({ x: e.at.x, y: e.at.y, age: 0, life: 0.7, text: `+${FOES[e.foe].pays}`, color: colors.dim })
        if (e.foe === 'zeroday') this.shake = 0.5
      } else if (e.is === 'leak') {
        rings.push({ x: e.at.x, y: e.at.y, age: 0, life: 0.6, size: 2.2, color: colors.danger })
        words.push({ x: e.at.x, y: e.at.y - 0.5, age: 0, life: 1, text: `−${e.harm}`, color: colors.danger })
        this.shake = Math.min(0.4, this.shake + 0.06 + e.harm * 0.04)
        this.hurt = 1
      } else if (e.is === 'cut') {
        burst(e.at.x, e.at.y, '#c9a23c', 14, 3)
        words.push({ x: e.at.x, y: e.at.y, age: 0, life: 1.2, text: 'cable cut', color: colors.danger })
      } else if (e.is === 'income') {
        rings.push({ x: e.at.x, y: e.at.y, age: 0, life: 0.25, size: 0.4, color: colors.accent })
      }
    },

    step(seconds: number) {
      passed = seconds
      this.hurt = Math.max(0, this.hurt - seconds * 3)
      const age = <T extends { age: number; life: number }>(all: T[]) => all.filter((a) => (a.age += seconds) < a.life)
      bits = age(bits)
      lines = age(lines)
      rings = age(rings)
      words = age(words)
      for (const b of bits) { b.x += b.vx * seconds; b.y += b.vy * seconds; b.vx *= 1 - 3 * seconds; b.vy *= 1 - 3 * seconds }
      this.shake = calm ? 0 : Math.max(0, this.shake - seconds * 1.2)
    },

    busy: () => bits.length + lines.length + rings.length + words.length > 0,

    draw(pen: CanvasRenderingContext2D, t: number, colors: Colors) {
      const at = (v: number) => (v + 0.5) * t
      pen.lineCap = 'round'
      for (const l of lines) {
        const fade = 1 - l.age / l.life
        pen.globalAlpha = fade
        pen.strokeStyle = colors.accent
        pen.lineWidth = t * (l.heavy ? 0.2 * fade + 0.04 : 0.08)
        // A firewall's shot travels; a scanner's strikes at once.
        const from = l.heavy ? 0 : Math.max(0, l.age / l.life - 0.35), to = l.heavy ? 1 : Math.min(1, l.age / l.life + 0.35)
        pen.beginPath()
        pen.moveTo(at(l.x + (l.tx - l.x) * from), at(l.y + (l.ty - l.y) * from))
        pen.lineTo(at(l.x + (l.tx - l.x) * to), at(l.y + (l.ty - l.y) * to))
        pen.stroke()
      }
      for (const r of rings) {
        pen.globalAlpha = 1 - r.age / r.life
        pen.strokeStyle = r.color
        pen.lineWidth = t * 0.09
        pen.beginPath()
        pen.arc(at(r.x), at(r.y), t * r.size * (0.3 + 0.7 * (r.age / r.life)), 0, Math.PI * 2)
        pen.stroke()
      }
      for (const b of bits) {
        pen.globalAlpha = 1 - b.age / b.life
        pen.fillStyle = b.color
        pen.fillRect(at(b.x) - (b.size * t) / 2, at(b.y) - (b.size * t) / 2, b.size * t, b.size * t)
      }
      pen.font = `600 ${Math.max(11, t * 0.42)}px system-ui, sans-serif`
      pen.textAlign = 'center'
      for (const w of words) {
        pen.globalAlpha = Math.min(1, 2 * (1 - w.age / w.life))
        pen.fillStyle = w.color
        pen.fillText(w.text, at(w.x), at(w.y) - (w.age / w.life) * t * 0.7)
      }
      pen.globalAlpha = 1
    },
  }
}

export type Effects = ReturnType<typeof createEffects>
